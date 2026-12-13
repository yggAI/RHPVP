/** Zero-dependency static build: public/ -> dist/ */
/** Zero-dependency static build: public/ -> dist/ */
// 网络盘（OSS mount）上递归删除目录会卡死/报"Directory not empty"伪条目，
// 故改为合并覆盖式构建：dist 中的陈旧多余文件不影响运行（引用均带版本号缓存键）。
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true, force: true });
console.log('built dist/ from public/ (merge-copy)');
