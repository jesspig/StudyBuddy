/**
 * 构建信息（T-06 步骤 3）。
 *
 * 提交号与构建时间由 `build.ts` 通过 `--define` 注入。源码运行时这两个标识不存在，
 * 用 `typeof` 探测是安全的（JS 里 typeof 未声明标识符不会抛错），
 * 因此在 `bun run src/main.ts` 与编译产物里都能工作，无需两份逻辑。
 */
declare const __BUILD_COMMIT__: string | undefined;
declare const __BUILD_TIME__: string | undefined;

export const BUILD_COMMIT: string = typeof __BUILD_COMMIT__ === 'string' ? __BUILD_COMMIT__ : 'dev';
export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : 'dev';

export const IS_COMPILED: boolean = BUILD_COMMIT !== 'dev';
