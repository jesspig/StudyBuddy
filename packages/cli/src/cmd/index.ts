import type { Domain } from '../lib/domain.ts';
import init from './init/index.ts';
import srs from './srs/index.ts';
import kb from './kb/index.ts';
import query from './query/index.ts';
import score from './score/index.ts';
import memory from './memory/index.ts';
import source from './source/index.ts';
import lint from './lint/index.ts';

/**
 * IF-01 的八个域。顺序即 `learn-note --help` 的展示顺序：
 * 先写「让工作区出现」（init），再写日常高频（srs、kb、query），
 * 最后是评分、画像、来源与校验这些按需调用的域。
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
};

export const DOMAIN_NAMES: readonly string[] = Object.keys(DOMAINS);
