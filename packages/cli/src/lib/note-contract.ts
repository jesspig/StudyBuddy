import { CliError, EXIT } from './exit.ts';

/**
 * v2 笔记字段契约的唯一读取点。
 *
 * v2 的 frontmatter 只保留单值 `concept`；主题由笔记所在目录决定，不再冗余存
 * `topic`。但迁移前的 v1 笔记仍可能有 `topic` 与 `knows[]`，迁移后的历史笔记
 * 也可能两种字段都没有。这里把「怎么读」收在一处：调用方只拿规范化结果，
 * 不再各自判断字段是否存在——那正是 v2 迁移后 kb show 退出 3、kb sync 全量
 * 跳过的根因。
 *
 * 兼容回退必须显式标记，不能悄悄吞掉：compatFallback=true 表示概念来自
 * `knows[0]`，调用方应把它写进报告，让遗留数据可被发现与清理。
 */

export interface NoteFields {
  /** 主题：优先 frontmatter 的 topic，缺失时取相对路径首段。 */
  topic: string;
  /** 概念 id；笔记未关联概念时为 null，由调用方决定是否算错误。 */
  concept: string | null;
  /** 概念来源：v2 单值、v1 兼容回退，或没有关联。 */
  conceptSource: 'concept' | 'knows[0]' | null;
  /** 主题来源：frontmatter 或路径推导。 */
  topicSource: 'topic' | 'path';
  /** 是否走了 knows[0] 兼容回退。 */
  compatFallback: boolean;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function assertNoteContract(data: object, relPath: string): NoteFields {
  const fields = data as Record<string, unknown>;

  const rawConcept = fields['concept'];
  if (rawConcept !== undefined && rawConcept !== null && typeof rawConcept !== 'string') {
    throw new CliError(EXIT.DATA, `${relPath} 的 concept 必须是字符串`);
  }
  const rawKnows = fields['knows'];
  if (rawKnows !== undefined && rawKnows !== null && !Array.isArray(rawKnows)) {
    throw new CliError(EXIT.DATA, `${relPath} 的 knows 必须是数组`);
  }
  const rawTopic = fields['topic'];
  if (rawTopic !== undefined && rawTopic !== null && typeof rawTopic !== 'string') {
    throw new CliError(EXIT.DATA, `${relPath} 的 topic 必须是字符串`);
  }

  const declaredTopic = text(rawTopic);
  const segments = relPath.split(/[\\/]/).filter(Boolean);
  const topic = declaredTopic ?? segments[0] ?? '';
  if (!topic) throw new CliError(EXIT.DATA, `${relPath} 缺少 topic 且无法从路径推导主题`);

  const concept = text(rawConcept);
  const legacy = Array.isArray(rawKnows) ? text(rawKnows[0]) : null;
  const conceptSource: NoteFields['conceptSource'] = concept ? 'concept' : legacy ? 'knows[0]' : null;

  return {
    topic,
    concept: concept ?? legacy,
    conceptSource,
    topicSource: declaredTopic ? 'topic' : 'path',
    compatFallback: conceptSource === 'knows[0]',
  };
}
