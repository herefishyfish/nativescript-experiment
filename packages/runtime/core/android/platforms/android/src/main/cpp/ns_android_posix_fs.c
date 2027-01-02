#define _POSIX_C_SOURCE 200809L

#include "ns_android_posix_fs.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#define NS_FS_DEFAULT_DIR_MODE 0755U
#define NS_FS_DEFAULT_FILE_MODE 0644U
#define NS_FS_COPY_CHUNK_SIZE 65536U
#define NS_FS_MAX_RECURSION_DEPTH 256U

static ns_fs_status_t ns_map_errno(int err) {
  switch (err) {
    case ENOENT:
      return NS_FS_ERR_NOT_FOUND;
    case EISDIR:
      return NS_FS_ERR_IS_DIR;
    case ENOTDIR:
      return NS_FS_ERR_NOT_DIR;
    case EACCES:
    case EPERM:
    case EROFS:
      return NS_FS_ERR_ACCESS;
    case ENAMETOOLONG:
      return NS_FS_ERR_PATH_TOO_LONG;
    case ENOMEM:
      return NS_FS_ERR_NOMEM;
    case EINVAL:
      return NS_FS_ERR_INVALID_ARG;
    default:
      return NS_FS_ERR_IO;
  }
}

static ns_fs_status_t ns_validate_path(const char *path, size_t *out_len) {
  if (path == NULL || path[0] == '\0') {
    return NS_FS_ERR_INVALID_ARG;
  }
  size_t len = strnlen(path, NS_FS_MAX_PATH);
  if (len >= NS_FS_MAX_PATH) {
    return NS_FS_ERR_PATH_TOO_LONG;
  }
  if (out_len != NULL) {
    *out_len = len;
  }
  return NS_FS_OK;
}

static char *ns_dup_string(const char *src, size_t len) {
  char *copy = (char *)malloc(len + 1U);
  if (copy == NULL) {
    return NULL;
  }
  memcpy(copy, src, len);
  copy[len] = '\0';
  return copy;
}

static ns_fs_status_t ns_join_child_path(
    const char *dir,
    size_t dir_len,
    const char *name,
    char *out,
    size_t out_cap,
    size_t *out_len) {
  size_t name_len = strlen(name);
  int needs_sep = (dir_len > 0U && dir[dir_len - 1U] != '/') ? 1 : 0;
  size_t total = dir_len + (size_t)needs_sep + name_len;
  if (total >= out_cap) {
    return NS_FS_ERR_PATH_TOO_LONG;
  }
  memcpy(out, dir, dir_len);
  size_t pos = dir_len;
  if (needs_sep) {
    out[pos++] = '/';
  }
  memcpy(out + pos, name, name_len);
  out[total] = '\0';
  if (out_len != NULL) {
    *out_len = total;
  }
  return NS_FS_OK;
}

static int ns_open_retry(const char *path, int flags, mode_t mode) {
  int fd;
  do {
    fd = open(path, flags, mode);
  } while (fd < 0 && errno == EINTR);
  return fd;
}

static ns_fs_status_t ns_write_all(int fd, const uint8_t *data, size_t len) {
  size_t written = 0U;
  while (written < len) {
    ssize_t n = write(fd, data + written, len - written);
    if (n < 0) {
      if (errno == EINTR) {
        continue;
      }
      return ns_map_errno(errno);
    }
    if (n == 0) {
      return NS_FS_ERR_IO;
    }
    written += (size_t)n;
  }
  return NS_FS_OK;
}

static ns_fs_status_t ns_ensure_parent_dir(const char *path) {
  size_t len = 0U;
  ns_fs_status_t st = ns_validate_path(path, &len);
  if (st != NS_FS_OK) {
    return st;
  }
  const char *slash = strrchr(path, '/');
  if (slash == NULL || slash == path) {
    return NS_FS_OK;
  }
  size_t parent_len = (size_t)(slash - path);
  char parent[NS_FS_MAX_PATH];
  if (parent_len >= sizeof(parent)) {
    return NS_FS_ERR_PATH_TOO_LONG;
  }
  memcpy(parent, path, parent_len);
  parent[parent_len] = '\0';
  return ns_fs_mkdir_p(parent, NS_FS_DEFAULT_DIR_MODE);
}

ns_fs_status_t ns_fs_stat(const char *path, ns_fs_stat_t *out_stat) {
  if (out_stat == NULL) {
    return NS_FS_ERR_INVALID_ARG;
  }
  memset(out_stat, 0, sizeof(*out_stat));
  ns_fs_status_t check = ns_validate_path(path, NULL);
  if (check != NS_FS_OK) {
    return check;
  }
  struct stat st;
  if (stat(path, &st) != 0) {
    if (errno == ENOENT || errno == ENOTDIR) {
      return NS_FS_OK;
    }
    return ns_map_errno(errno);
  }
  out_stat->exists = 1;
  out_stat->is_dir = S_ISDIR(st.st_mode) ? 1 : 0;
  out_stat->is_file = S_ISREG(st.st_mode) ? 1 : 0;
  out_stat->size = (out_stat->is_file && st.st_size > 0) ? (uint64_t)st.st_size : 0U;
  out_stat->mtime_ms =
      ((int64_t)st.st_mtim.tv_sec * 1000LL) + ((int64_t)st.st_mtim.tv_nsec / 1000000LL);
  return NS_FS_OK;
}

ns_fs_status_t ns_fs_mkdir_p(const char *path, uint32_t mode) {
  size_t len = 0U;
  ns_fs_status_t check = ns_validate_path(path, &len);
  if (check != NS_FS_OK) {
    return check;
  }
  mode_t dir_mode = (mode == 0U) ? (mode_t)NS_FS_DEFAULT_DIR_MODE : (mode_t)mode;
  char buf[NS_FS_MAX_PATH];
  memcpy(buf, path, len + 1U);

  while (len > 1U && buf[len - 1U] == '/') {
    buf[--len] = '\0';
  }
  if (len == 1U && buf[0] == '/') {
    return NS_FS_OK;
  }

  for (size_t i = 1U; i < len; ++i) {
    if (buf[i] == '/') {
      buf[i] = '\0';
      if (mkdir(buf, dir_mode) != 0 && errno != EEXIST) {
        return ns_map_errno(errno);
      }
      struct stat st;
      if (stat(buf, &st) != 0) {
        return ns_map_errno(errno);
      }
      if (!S_ISDIR(st.st_mode)) {
        return NS_FS_ERR_NOT_DIR;
      }
      buf[i] = '/';
    }
  }

  if (mkdir(buf, dir_mode) != 0) {
    if (errno != EEXIST) {
      return ns_map_errno(errno);
    }
    struct stat st;
    if (stat(buf, &st) != 0) {
      return ns_map_errno(errno);
    }
    if (!S_ISDIR(st.st_mode)) {
      return NS_FS_ERR_NOT_DIR;
    }
  }
  return NS_FS_OK;
}

ns_fs_status_t ns_fs_ensure_file(const char *path) {
  ns_fs_status_t check = ns_validate_path(path, NULL);
  if (check != NS_FS_OK) {
    return check;
  }
  struct stat st;
  if (stat(path, &st) == 0) {
    return S_ISDIR(st.st_mode) ? NS_FS_ERR_IS_DIR : NS_FS_OK;
  }
  if (errno != ENOENT) {
    return ns_map_errno(errno);
  }
  ns_fs_status_t parent_st = ns_ensure_parent_dir(path);
  if (parent_st != NS_FS_OK) {
    return parent_st;
  }
  int fd = ns_open_retry(path, O_WRONLY | O_CREAT | O_CLOEXEC, (mode_t)NS_FS_DEFAULT_FILE_MODE);
  if (fd < 0) {
    return ns_map_errno(errno);
  }
  if (close(fd) != 0) {
    return ns_map_errno(errno);
  }
  return NS_FS_OK;
}

ns_fs_status_t ns_fs_read_file(const char *path, ns_fs_buffer_t *out_buf) {
  if (out_buf == NULL) {
    return NS_FS_ERR_INVALID_ARG;
  }
  out_buf->data = NULL;
  out_buf->size = 0U;

  ns_fs_status_t check = ns_validate_path(path, NULL);
  if (check != NS_FS_OK) {
    return check;
  }
  int fd = ns_open_retry(path, O_RDONLY | O_CLOEXEC, 0);
  if (fd < 0) {
    return ns_map_errno(errno);
  }

  struct stat st;
  if (fstat(fd, &st) != 0) {
    int err = errno;
    close(fd);
    return ns_map_errno(err);
  }
  if (S_ISDIR(st.st_mode)) {
    close(fd);
    return NS_FS_ERR_IS_DIR;
  }

  size_t capacity = (st.st_size > 0) ? (size_t)st.st_size : 4096U;
  uint8_t *data = (uint8_t *)malloc(capacity);
  if (data == NULL) {
    close(fd);
    return NS_FS_ERR_NOMEM;
  }

  size_t total = 0U;
  for (;;) {
    if (total == capacity) {
      if (capacity > SIZE_MAX / 2U) {
        free(data);
        close(fd);
        return NS_FS_ERR_NOMEM;
      }
      size_t next_cap = capacity * 2U;
      uint8_t *resized = (uint8_t *)realloc(data, next_cap);
      if (resized == NULL) {
        free(data);
        close(fd);
        return NS_FS_ERR_NOMEM;
      }
      data = resized;
      capacity = next_cap;
    }
    ssize_t n = read(fd, data + total, capacity - total);
    if (n < 0) {
      if (errno == EINTR) {
        continue;
      }
      int err = errno;
      free(data);
      close(fd);
      return ns_map_errno(err);
    }
    if (n == 0) {
      break;
    }
    total += (size_t)n;
  }

  close(fd);
  if (total == 0U) {
    free(data);
    out_buf->data = NULL;
    out_buf->size = 0U;
    return NS_FS_OK;
  }
  out_buf->data = data;
  out_buf->size = total;
  return NS_FS_OK;
}

void ns_fs_buffer_free(ns_fs_buffer_t *buf) {
  if (buf == NULL) {
    return;
  }
  free(buf->data);
  buf->data = NULL;
  buf->size = 0U;
}

ns_fs_status_t ns_fs_write_file(const char *path, const uint8_t *data, size_t len, int append) {
  ns_fs_status_t check = ns_validate_path(path, NULL);
  if (check != NS_FS_OK) {
    return check;
  }
  if (len > 0U && data == NULL) {
    return NS_FS_ERR_INVALID_ARG;
  }
  struct stat st;
  if (stat(path, &st) == 0 && S_ISDIR(st.st_mode)) {
    return NS_FS_ERR_IS_DIR;
  }
  ns_fs_status_t parent_st = ns_ensure_parent_dir(path);
  if (parent_st != NS_FS_OK) {
    return parent_st;
  }

  int flags = O_WRONLY | O_CREAT | O_CLOEXEC | (append ? O_APPEND : O_TRUNC);
  int fd = ns_open_retry(path, flags, (mode_t)NS_FS_DEFAULT_FILE_MODE);
  if (fd < 0) {
    return ns_map_errno(errno);
  }
  ns_fs_status_t write_st = (len > 0U) ? ns_write_all(fd, data, len) : NS_FS_OK;
  int close_rc = close(fd);
  if (write_st != NS_FS_OK) {
    return write_st;
  }
  return (close_rc == 0) ? NS_FS_OK : ns_map_errno(errno);
}

ns_fs_status_t ns_fs_copy_file(const char *src_path, const char *dest_path) {
  ns_fs_status_t st = ns_validate_path(src_path, NULL);
  if (st != NS_FS_OK) {
    return st;
  }
  st = ns_validate_path(dest_path, NULL);
  if (st != NS_FS_OK) {
    return st;
  }

  int src_fd = ns_open_retry(src_path, O_RDONLY | O_CLOEXEC, 0);
  if (src_fd < 0) {
    return ns_map_errno(errno);
  }
  struct stat src_stat;
  if (fstat(src_fd, &src_stat) != 0) {
    int err = errno;
    close(src_fd);
    return ns_map_errno(err);
  }
  if (S_ISDIR(src_stat.st_mode)) {
    close(src_fd);
    return NS_FS_ERR_IS_DIR;
  }

  st = ns_ensure_parent_dir(dest_path);
  if (st != NS_FS_OK) {
    close(src_fd);
    return st;
  }
  int dst_fd = ns_open_retry(
      dest_path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, (mode_t)NS_FS_DEFAULT_FILE_MODE);
  if (dst_fd < 0) {
    int err = errno;
    close(src_fd);
    return ns_map_errno(err);
  }

  uint8_t *chunk = (uint8_t *)malloc(NS_FS_COPY_CHUNK_SIZE);
  if (chunk == NULL) {
    close(src_fd);
    close(dst_fd);
    return NS_FS_ERR_NOMEM;
  }

  ns_fs_status_t copy_st = NS_FS_OK;
  for (;;) {
    ssize_t n = read(src_fd, chunk, NS_FS_COPY_CHUNK_SIZE);
    if (n < 0) {
      if (errno == EINTR) {
        continue;
      }
      copy_st = ns_map_errno(errno);
      break;
    }
    if (n == 0) {
      break;
    }
    copy_st = ns_write_all(dst_fd, chunk, (size_t)n);
    if (copy_st != NS_FS_OK) {
      break;
    }
  }

  free(chunk);
  close(src_fd);
  int dst_close = close(dst_fd);
  if (copy_st != NS_FS_OK) {
    return copy_st;
  }
  return (dst_close == 0) ? NS_FS_OK : ns_map_errno(errno);
}

ns_fs_status_t ns_fs_rename(const char *old_path, const char *new_path) {
  ns_fs_status_t st = ns_validate_path(old_path, NULL);
  if (st != NS_FS_OK) {
    return st;
  }
  st = ns_validate_path(new_path, NULL);
  if (st != NS_FS_OK) {
    return st;
  }
  st = ns_ensure_parent_dir(new_path);
  if (st != NS_FS_OK) {
    return st;
  }
  if (rename(old_path, new_path) != 0) {
    return ns_map_errno(errno);
  }
  return NS_FS_OK;
}

static ns_fs_status_t ns_remove_recursive_depth(const char *path, uint32_t depth) {
  if (depth > NS_FS_MAX_RECURSION_DEPTH) {
    return NS_FS_ERR_IO;
  }
  size_t len = 0U;
  ns_fs_status_t check = ns_validate_path(path, &len);
  if (check != NS_FS_OK) {
    return check;
  }

  struct stat st;
  if (lstat(path, &st) != 0) {
    return (errno == ENOENT) ? NS_FS_OK : ns_map_errno(errno);
  }
  if (!S_ISDIR(st.st_mode)) {
    return (unlink(path) == 0 || errno == ENOENT) ? NS_FS_OK : ns_map_errno(errno);
  }

  DIR *dir = opendir(path);
  if (dir == NULL) {
    return (errno == ENOENT) ? NS_FS_OK : ns_map_errno(errno);
  }

  char child[NS_FS_MAX_PATH];
  ns_fs_status_t result = NS_FS_OK;
  struct dirent *entry;
  while ((entry = readdir(dir)) != NULL) {
    if (strcmp(entry->d_name, ".") == 0 || strcmp(entry->d_name, "..") == 0) {
      continue;
    }
    ns_fs_status_t join_st = ns_join_child_path(path, len, entry->d_name, child, sizeof(child), NULL);
    if (join_st != NS_FS_OK) {
      result = join_st;
      break;
    }
    ns_fs_status_t child_st = ns_remove_recursive_depth(child, depth + 1U);
    if (child_st != NS_FS_OK) {
      result = child_st;
      break;
    }
  }
  closedir(dir);

  if (result != NS_FS_OK) {
    return result;
  }
  return (rmdir(path) == 0 || errno == ENOENT) ? NS_FS_OK : ns_map_errno(errno);
}

ns_fs_status_t ns_fs_remove_recursive(const char *path) {
  return ns_remove_recursive_depth(path, 0U);
}

ns_fs_status_t ns_fs_clear_dir(const char *dir_path) {
  size_t len = 0U;
  ns_fs_status_t check = ns_validate_path(dir_path, &len);
  if (check != NS_FS_OK) {
    return check;
  }
  DIR *dir = opendir(dir_path);
  if (dir == NULL) {
    return (errno == ENOENT) ? NS_FS_OK : ns_map_errno(errno);
  }

  char child[NS_FS_MAX_PATH];
  ns_fs_status_t result = NS_FS_OK;
  struct dirent *entry;
  while ((entry = readdir(dir)) != NULL) {
    if (strcmp(entry->d_name, ".") == 0 || strcmp(entry->d_name, "..") == 0) {
      continue;
    }
    ns_fs_status_t join_st =
        ns_join_child_path(dir_path, len, entry->d_name, child, sizeof(child), NULL);
    if (join_st != NS_FS_OK) {
      result = join_st;
      break;
    }
    ns_fs_status_t child_st = ns_remove_recursive_depth(child, 1U);
    if (child_st != NS_FS_OK) {
      result = child_st;
      break;
    }
  }
  closedir(dir);
  return result;
}

ns_fs_status_t ns_fs_list_dir(const char *dir_path, ns_fs_dir_list_t *out_list) {
  if (out_list == NULL) {
    return NS_FS_ERR_INVALID_ARG;
  }
  out_list->entries = NULL;
  out_list->count = 0U;

  size_t dir_len = 0U;
  ns_fs_status_t check = ns_validate_path(dir_path, &dir_len);
  if (check != NS_FS_OK) {
    return check;
  }

  DIR *dir = opendir(dir_path);
  if (dir == NULL) {
    return ns_map_errno(errno);
  }

  size_t capacity = 16U;
  ns_fs_dirent_t *entries = (ns_fs_dirent_t *)calloc(capacity, sizeof(ns_fs_dirent_t));
  if (entries == NULL) {
    closedir(dir);
    return NS_FS_ERR_NOMEM;
  }

  size_t count = 0U;
  char child_buf[NS_FS_MAX_PATH];
  ns_fs_status_t result = NS_FS_OK;
  struct dirent *entry;
  while ((entry = readdir(dir)) != NULL) {
    if (strcmp(entry->d_name, ".") == 0 || strcmp(entry->d_name, "..") == 0) {
      continue;
    }
    size_t child_len = 0U;
    ns_fs_status_t join_st =
        ns_join_child_path(dir_path, dir_len, entry->d_name, child_buf, sizeof(child_buf), &child_len);
    if (join_st != NS_FS_OK) {
      result = join_st;
      break;
    }

    if (count == capacity) {
      size_t next_cap = capacity * 2U;
      ns_fs_dirent_t *resized =
          (ns_fs_dirent_t *)realloc(entries, next_cap * sizeof(ns_fs_dirent_t));
      if (resized == NULL) {
        result = NS_FS_ERR_NOMEM;
        break;
      }
      entries = resized;
      capacity = next_cap;
    }

    size_t name_len = strlen(entry->d_name);
    char *name_copy = ns_dup_string(entry->d_name, name_len);
    char *path_copy = ns_dup_string(child_buf, child_len);
    if (name_copy == NULL || path_copy == NULL) {
      free(name_copy);
      free(path_copy);
      result = NS_FS_ERR_NOMEM;
      break;
    }

    struct stat child_stat;
    int is_dir = (stat(child_buf, &child_stat) == 0 && S_ISDIR(child_stat.st_mode)) ? 1 : 0;

    entries[count].name = name_copy;
    entries[count].path = path_copy;
    entries[count].is_dir = is_dir;
    count++;
  }
  closedir(dir);

  if (result != NS_FS_OK) {
    out_list->entries = entries;
    out_list->count = count;
    ns_fs_dir_list_free(out_list);
    return result;
  }

  out_list->entries = entries;
  out_list->count = count;
  return NS_FS_OK;
}

void ns_fs_dir_list_free(ns_fs_dir_list_t *list) {
  if (list == NULL) {
    return;
  }
  if (list->entries != NULL) {
    for (size_t i = 0U; i < list->count; ++i) {
      free(list->entries[i].name);
      free(list->entries[i].path);
    }
    free(list->entries);
  }
  list->entries = NULL;
  list->count = 0U;
}
