import { defineCommand, type CommandDef } from 'citty';
import { CliError, EXIT } from './exit.ts';

/**
 * T-01 骨架期的占位指令。
 *
 * 被调用时立刻抛错并以退出码 1 结束，绝不静默返回成功。理由是
 * `CONSTITUTION` 的「报错优于静默降级」：骨架阶段如果让 `srs due` 安静退出 0，
 * 上层技能会以为调度跑完了，这种错误要等到很久以后才暴露。
 *
 * T-03 会用真实实现逐条替换这些占位，占位本身不该活过 ST-01。
 */
export function notImplemented(domain: string, command: string): CommandDef {
  const label = `${domain} ${command}`;

  return defineCommand({
    meta: {
      name: command,
      description: `${label}（尚未实现，T-03 迁入）`,
    },
    run() {
      throw new CliError(
        EXIT.USAGE,
        `${label} 尚未实现：T-01 只装配命令面，实现在 T-03 迁入`,
      );
    },
  });
}
