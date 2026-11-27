import fs from 'node:fs';
import path from 'node:path';
import { COMMON_ARGS, defineCliCommand, positional, stringArg } from '../../lib/command.ts';
import { numberArg, optionalString } from '../../lib/args.ts';
import { assertSlug } from '../../lib/util.ts';
import { readState } from '../../lib/store.ts';
import { paramsOf, readReviews, retentionOf } from '../../lib/srs-model.ts';
import { comparePolicies } from '../../lib/replay-compare.ts';
import { CliError, EXIT } from '../../lib/exit.ts';
import type { TopicState } from '../../schema/state.ts';

export const USAGE: Record<string, string> = {
  'replay-eval': '<topic> [--candidate <候选文件>] [--desired-retention N]  只读 FSRS 候选回放评估',
};

export const HELP: Record<string, string> = {
  'replay-eval': [
    'replay-eval — 用冻结的 reviews 对照 incumbent 与候选 FSRS 参数。',
    '',
    '参数：',
    '  <topic>                  主题 slug',
    '  --candidate <文件>       候选参数 JSON：21 个浮点数组，或 { "params": [...] }',
    '  --desired-retention N    目标保持率，缺省取主题 state.json 的值（0 < N < 1）',
    '',
    '输出：',
    '  incumbent / candidate   log loss、平均间隔、预算—达成度曲线',
    '  keep_incumbent          候选不严格优于 incumbent 时为 true（绝不自动 promote）',
    '  disclaimer              仅为调度拟合指标，不代表学习成效',
    '',
    '行为（只读）：',
    '  仅读 state.json 与 reviews.jsonl，经 replayCard / scheduleReview 重放；',
    '  不调用 saveState，不写 state.json、reviews.jsonl 或 notes。',
    '  elapsed < 0 视为非法输入，直接报错。',
  ].join('\n'),
};

function candidateParamsFrom(file: string): readonly number[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CliError(EXIT.DATA, '候选参数文件读取失败（' + file + '）：' + detail);
  }
  if (Array.isArray(parsed)) return parsed as readonly number[];
  if (parsed !== null && typeof parsed === 'object'
    && Array.isArray((parsed as { params?: unknown }).params)) {
    return (parsed as { params: readonly number[] }).params;
  }
  throw new CliError(EXIT.USAGE, '候选参数文件必须是 21 个数值的数组，或包含 params 数组的对象');
}

export const replayEvalCommand = defineCliCommand({
  name: 'replay-eval',
  summary: '候选回放评估',
  usage: USAGE['replay-eval'] as string,
  help: HELP['replay-eval'] as string,
  args: {
    ...COMMON_ARGS,
    topic: positional('主题 slug'),
    candidate: stringArg('候选参数 JSON 文件'),
    desiredRetention: { type: 'string' as const, description: '目标保持率 0..1', alias: 'desired-retention' },
  },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const reviews = readReviews(workspace, slug);
    const baselineParams = paramsOf(state);
    const retention = args.desiredRetention === undefined
      ? retentionOf(state)
      : numberArg(args.desiredRetention, 'desired-retention', 0, 1);
    if (retention <= 0 || retention >= 1) {
      throw new CliError(EXIT.USAGE, '--desired-retention 必须在 (0, 1) 内');
    }

    const candidateFile = optionalString(args.candidate);
    const candidateParams = candidateFile === undefined ? baselineParams : candidateParamsFrom(candidateFile);

    let comparison;
    try {
      comparison = comparePolicies(reviews, baselineParams, candidateParams, retention);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new CliError(EXIT.DATA, detail);
    }

    return {
      incumbent: comparison.incumbent,
      candidate: comparison.candidate,
      keep_incumbent: comparison.keepIncumbent,
      disclaimer: '仅为调度拟合指标，不代表学习成效',
    };
  },
});
