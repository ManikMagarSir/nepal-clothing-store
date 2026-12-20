import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { StorageService } from '../data/store';

/** Stores product images on the local filesystem (Docker volume on VPS). */
export function createLocalStorage(uploadDir: string): StorageService {
  const root = resolve(uploadDir);

  function resolveInsideRoot(relativePath: string): string {
    const target = resolve(root, relativePath);
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      throw new Error('VALIDATION_ERROR: invalid storage path');
    }
    return target;
  }

  return {
    async upload(relativePath: string, data: ArrayBuffer, _contentType: string): Promise<void> {
      const target = resolveInsideRoot(relativePath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(data));
    },

    async remove(relativePath: string): Promise<void> {
      const target = resolveInsideRoot(relativePath);
      try {
        await rm(target, { force: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    },
  };
}
