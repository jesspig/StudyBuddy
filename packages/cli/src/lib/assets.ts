/**
 * 内嵌资源（C-04：模板与 schema 文档必须编进二进制）。
 *
 * 用 Bun 的文本导入而不是运行时读文件：`bun build --compile` 会在打包时
 * 把内容内联进二进制，装到任何目录都不再依赖安装路径下的模板文件。
 * 这一条在 T-01 已经用 `--version` 的 JSON 导入验证过一次同样的机制。
 */
import agentsTemplate from '../templates/AGENTS.md' with { type: 'text' };

/** 工作区初始化时写出的 AGENTS.md 正文。 */
export const AGENTS_TEMPLATE: string = agentsTemplate;
