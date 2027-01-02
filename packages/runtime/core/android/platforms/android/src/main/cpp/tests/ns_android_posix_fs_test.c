#define _POSIX_C_SOURCE 200809L

#include "../ns_android_posix_fs.h"

#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void make_path(char *out, size_t cap, const char *root, const char *rel) {
  int n = snprintf(out, cap, "%s/%s", root, rel);
  assert(n > 0 && (size_t)n < cap);
}

static void test_invalid_arguments(void) {
  ns_fs_stat_t st;
  assert(ns_fs_stat(NULL, &st) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_stat("", &st) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_stat("/tmp", NULL) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_mkdir_p("", 0755U) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_ensure_file(NULL) == NS_FS_ERR_INVALID_ARG);

  ns_fs_buffer_t buf;
  assert(ns_fs_read_file(NULL, &buf) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_read_file("/tmp/missing", NULL) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_write_file("/tmp/x", NULL, 4U, 0) == NS_FS_ERR_INVALID_ARG);
  assert(ns_fs_list_dir("/tmp", NULL) == NS_FS_ERR_INVALID_ARG);
}

static void test_dirs_files_and_rw(const char *root) {
  char nested_dir[512];
  char file_path[512];
  char empty_file[512];
  make_path(nested_dir, sizeof(nested_dir), root, "a/b/c");
  make_path(file_path, sizeof(file_path), root, "a/b/c/data.bin");
  make_path(empty_file, sizeof(empty_file), root, "empty/zero.txt");

  ns_fs_stat_t st;
  assert(ns_fs_stat(nested_dir, &st) == NS_FS_OK);
  assert(st.exists == 0);

  assert(ns_fs_mkdir_p(nested_dir, 0755U) == NS_FS_OK);
  assert(ns_fs_mkdir_p(nested_dir, 0755U) == NS_FS_OK);
  assert(ns_fs_stat(nested_dir, &st) == NS_FS_OK);
  assert(st.exists == 1 && st.is_dir == 1 && st.is_file == 0);

  /* ensure_file creates nested parent and rejects directory target */
  assert(ns_fs_ensure_file(nested_dir) == NS_FS_ERR_IS_DIR);
  assert(ns_fs_ensure_file(empty_file) == NS_FS_OK);
  assert(ns_fs_stat(empty_file, &st) == NS_FS_OK);
  assert(st.exists == 1 && st.is_file == 1 && st.size == 0U);

  /* Read 0-byte file cleanly */
  ns_fs_buffer_t empty_buf;
  assert(ns_fs_read_file(empty_file, &empty_buf) == NS_FS_OK);
  assert(empty_buf.data == NULL && empty_buf.size == 0U);
  ns_fs_buffer_free(&empty_buf);

  /* Binary write + append including NUL bytes */
  const uint8_t part1[] = {0x00U, 0x41U, 0x7FU, 0xFFU, 0x10U};
  const uint8_t part2[] = {0x20U, 0x00U, 0xABU};
  assert(ns_fs_write_file(nested_dir, part1, sizeof(part1), 0) == NS_FS_ERR_IS_DIR);
  assert(ns_fs_write_file(file_path, part1, sizeof(part1), 0) == NS_FS_OK);
  assert(ns_fs_write_file(file_path, part2, sizeof(part2), 1) == NS_FS_OK);

  assert(ns_fs_stat(file_path, &st) == NS_FS_OK);
  assert(st.exists == 1 && st.is_file == 1 && st.size == sizeof(part1) + sizeof(part2));
  assert(st.mtime_ms > 0);

  /* mkdir_p fails with NOT_DIR if blocked by an existing regular file */
  char blocked_dir[512];
  make_path(blocked_dir, sizeof(blocked_dir), root, "a/b/c/data.bin/sub");
  assert(ns_fs_mkdir_p(blocked_dir, 0755U) == NS_FS_ERR_NOT_DIR);

  ns_fs_buffer_t buf;
  assert(ns_fs_read_file(file_path, &buf) == NS_FS_OK);
  assert(buf.size == sizeof(part1) + sizeof(part2));
  assert(memcmp(buf.data, part1, sizeof(part1)) == 0);
  assert(memcmp(buf.data + sizeof(part1), part2, sizeof(part2)) == 0);
  ns_fs_buffer_free(&buf);

  /* Reading missing file or directory fails cleanly */
  char missing[512];
  make_path(missing, sizeof(missing), root, "nope.txt");
  assert(ns_fs_read_file(missing, &buf) == NS_FS_ERR_NOT_FOUND);
  assert(ns_fs_read_file(nested_dir, &buf) == NS_FS_ERR_IS_DIR);
}

static void test_large_copy_rename_list_clear(const char *root) {
  char src[512];
  char dst[512];
  char renamed[512];
  char list_root[512];
  char sub_dir[512];

  make_path(list_root, sizeof(list_root), root, "listing");
  make_path(sub_dir, sizeof(sub_dir), root, "listing/sub");
  make_path(src, sizeof(src), root, "listing/big.bin");
  make_path(dst, sizeof(dst), root, "copied/big_copy.bin");
  make_path(renamed, sizeof(renamed), root, "listing/big_moved.bin");

  assert(ns_fs_mkdir_p(sub_dir, 0755U) == NS_FS_OK);

  /* Write 150 KiB (> 2 copy chunks) to exercise streaming chunked copy */
  const size_t big_size = 150U * 1024U + 37U;
  uint8_t *payload = (uint8_t *)malloc(big_size);
  assert(payload != NULL);
  for (size_t i = 0U; i < big_size; ++i) {
    payload[i] = (uint8_t)((i * 31U + 7U) & 0xFFU);
  }
  assert(ns_fs_write_file(src, payload, big_size, 0) == NS_FS_OK);
  assert(ns_fs_copy_file(src, dst) == NS_FS_OK);
  assert(ns_fs_copy_file(sub_dir, dst) == NS_FS_ERR_IS_DIR);

  ns_fs_buffer_t copied;
  assert(ns_fs_read_file(dst, &copied) == NS_FS_OK);
  assert(copied.size == big_size);
  assert(memcmp(copied.data, payload, big_size) == 0);
  ns_fs_buffer_free(&copied);
  free(payload);

  /* Rename file */
  assert(ns_fs_rename(src, renamed) == NS_FS_OK);
  ns_fs_stat_t st;
  assert(ns_fs_stat(src, &st) == NS_FS_OK && st.exists == 0);
  assert(ns_fs_stat(renamed, &st) == NS_FS_OK && st.exists == 1 && st.size == big_size);

  /* List directory entries */
  ns_fs_dir_list_t list;
  assert(ns_fs_list_dir(list_root, &list) == NS_FS_OK);
  assert(list.count == 2U);
  int saw_sub = 0;
  int saw_moved = 0;
  for (size_t i = 0U; i < list.count; ++i) {
    assert(list.entries[i].name != NULL);
    assert(list.entries[i].path != NULL);
    if (strcmp(list.entries[i].name, "sub") == 0) {
      assert(list.entries[i].is_dir == 1);
      saw_sub = 1;
    } else if (strcmp(list.entries[i].name, "big_moved.bin") == 0) {
      assert(list.entries[i].is_dir == 0);
      saw_moved = 1;
    }
  }
  assert(saw_sub == 1 && saw_moved == 1);
  ns_fs_dir_list_free(&list);

  /* Clear folder removes children while preserving folder itself */
  assert(ns_fs_clear_dir(list_root) == NS_FS_OK);
  assert(ns_fs_stat(list_root, &st) == NS_FS_OK && st.exists == 1 && st.is_dir == 1);
  assert(ns_fs_list_dir(list_root, &list) == NS_FS_OK);
  assert(list.count == 0U);
  ns_fs_dir_list_free(&list);
}

static void test_symlink_safe_remove(const char *root) {
  char real_dir[512];
  char real_file[512];
  char link_holder[512];
  char link_path[512];

  make_path(real_dir, sizeof(real_dir), root, "target_dir");
  make_path(real_file, sizeof(real_file), root, "target_dir/keep.txt");
  make_path(link_holder, sizeof(link_holder), root, "link_holder");
  make_path(link_path, sizeof(link_path), root, "link_holder/dir_link");

  const uint8_t msg[] = {'k', 'e', 'e', 'p'};
  assert(ns_fs_write_file(real_file, msg, sizeof(msg), 0) == NS_FS_OK);
  assert(ns_fs_mkdir_p(link_holder, 0755U) == NS_FS_OK);
  assert(symlink(real_dir, link_path) == 0);

  /* Recursive delete must unlink the symlink without deleting target_dir/keep.txt */
  assert(ns_fs_remove_recursive(link_holder) == NS_FS_OK);
  ns_fs_stat_t st;
  assert(ns_fs_stat(link_holder, &st) == NS_FS_OK && st.exists == 0);
  assert(ns_fs_stat(real_file, &st) == NS_FS_OK && st.exists == 1 && st.size == sizeof(msg));

  /* Idempotent removal of already-deleted path */
  assert(ns_fs_remove_recursive(link_holder) == NS_FS_OK);
}

int main(void) {
  char root[256];
  int n = snprintf(root, sizeof(root), "/tmp/ns_android_posix_fs_test_%ld", (long)getpid());
  assert(n > 0 && (size_t)n < sizeof(root));

  assert(ns_fs_remove_recursive(root) == NS_FS_OK);
  assert(ns_fs_mkdir_p(root, 0755U) == NS_FS_OK);

  test_invalid_arguments();
  test_dirs_files_and_rw(root);
  test_large_copy_rename_list_clear(root);
  test_symlink_safe_remove(root);

  assert(ns_fs_remove_recursive(root) == NS_FS_OK);
  ns_fs_stat_t st;
  assert(ns_fs_stat(root, &st) == NS_FS_OK && st.exists == 0);

  printf("ns_android_posix_fs_test: ALL PASSED\n");
  return 0;
}
