import { buildDomain } from '../../lib/domain.ts';
import {
  USAGE as COMMAND_USAGE,
  HELP as COMMAND_HELP,
  newCommand,
  fixCommand,
  checkCommand,
  reindexCommand,
  linksCommand,
  scanCommand,
  lintCommand,
} from './commands.ts';
import {
  USAGE as MAINT_USAGE,
  HELP as MAINT_HELP,
  renameCommand,
  moveCommand,
  rmCommand,
} from './maintenance.ts';
import { USAGE as SYNC_USAGE, HELP as SYNC_HELP, syncCommand } from './sync.ts';

export const DESCRIPTION = '知识库：笔记元数据、索引、链接与一致性';

export const USAGE: Record<string, string> = {
  ...COMMAND_USAGE,
  ...MAINT_USAGE,
  ...SYNC_USAGE,
};

export const HELP: Record<string, string> = {
  ...COMMAND_HELP,
  ...MAINT_HELP,
  ...SYNC_HELP,
};

export default buildDomain({
  name: 'kb',
  description: DESCRIPTION,
  commands: {
    new: newCommand,
    fix: fixCommand,
    check: checkCommand,
    reindex: reindexCommand,
    links: linksCommand,
    scan: scanCommand,
    lint: lintCommand,
    rename: renameCommand,
    move: moveCommand,
    rm: rmCommand,
    sync: syncCommand,
  },
  usage: USAGE,
});
