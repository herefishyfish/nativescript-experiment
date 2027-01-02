#ifndef NS_ANDROID_POSIX_FS_H
#define NS_ANDROID_POSIX_FS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define NS_FS_MAX_PATH 4096U

typedef enum ns_fs_status {
  NS_FS_OK = 0,
  NS_FS_ERR_INVALID_ARG = -1,
  NS_FS_ERR_NOT_FOUND = -2,
  NS_FS_ERR_IS_DIR = -3,
  NS_FS_ERR_NOT_DIR = -4,
  NS_FS_ERR_ACCESS = -5,
  NS_FS_ERR_PATH_TOO_LONG = -6,
  NS_FS_ERR_NOMEM = -7,
  NS_FS_ERR_IO = -8
} ns_fs_status_t;

typedef struct ns_fs_stat {
  int exists;
  int is_dir;
  int is_file;
  uint64_t size;
  int64_t mtime_ms;
} ns_fs_stat_t;

typedef struct ns_fs_buffer {
  uint8_t *data;
  size_t size;
} ns_fs_buffer_t;

typedef struct ns_fs_dirent {
  char *name;
  char *path;
  int is_dir;
} ns_fs_dirent_t;

typedef struct ns_fs_dir_list {
  ns_fs_dirent_t *entries;
  size_t count;
} ns_fs_dir_list_t;

ns_fs_status_t ns_fs_stat(const char *path, ns_fs_stat_t *out_stat);
ns_fs_status_t ns_fs_mkdir_p(const char *path, uint32_t mode);
ns_fs_status_t ns_fs_ensure_file(const char *path);

ns_fs_status_t ns_fs_read_file(const char *path, ns_fs_buffer_t *out_buf);
void ns_fs_buffer_free(ns_fs_buffer_t *buf);

ns_fs_status_t ns_fs_write_file(const char *path, const uint8_t *data, size_t len, int append);
ns_fs_status_t ns_fs_copy_file(const char *src_path, const char *dest_path);
ns_fs_status_t ns_fs_rename(const char *old_path, const char *new_path);
ns_fs_status_t ns_fs_remove_recursive(const char *path);
ns_fs_status_t ns_fs_clear_dir(const char *dir_path);

ns_fs_status_t ns_fs_list_dir(const char *dir_path, ns_fs_dir_list_t *out_list);
void ns_fs_dir_list_free(ns_fs_dir_list_t *list);

#ifdef __cplusplus
}
#endif

#endif /* NS_ANDROID_POSIX_FS_H */
