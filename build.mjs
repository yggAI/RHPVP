/** Zero-dependency static build: public/ -> dist/ */
import { rmSync, cpSync, mkdirSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
console.log('built dist/ from public/');
