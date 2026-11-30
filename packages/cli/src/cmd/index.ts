import type { Domain } from '../lib/domain.ts';
import init from './init/index.ts';
import srs from './srs/index.ts';
import kb from './kb/index.ts';
import query from './query/index.ts';
import score from './score/index.ts';
import memory from './memory/index.ts';
import source from './source/index.ts';
import lint from './lint/index.ts';
import evolve from './evolve/index.ts';

/**
 * 域表。顺序即 `study-buddy --help` 的展示顺序：
 * 先写「让工作区出现」（init），再写日常高频（srs、kb、query），
 * 接着是评分、画像、来源，最后是校验与教师侧进化。
 * 本表必须与 lib/surface.ts 的冻结命令面一致，surface.test.ts 会逐条核对。
 */
export const DOMAINS: Record<string, Domain> = {
  init,
  srs,
  kb,
  query,
  score,
  memory,
  source,
  lint,
  evolve,
};

export const DOMAIN_NAMES: readonly string[] = Object.keys(DOMAINS);
