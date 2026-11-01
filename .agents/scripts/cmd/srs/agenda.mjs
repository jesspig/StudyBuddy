import { assertSlug, formatSince, nowInfo } from '../../lib/util.mjs';
import { listTopics, readState } from '../../lib/store.mjs';
import { dueItems, readReviews, readSessions } from '../../lib/srs-model.mjs';

export const USAGE = '[--topic <slug>]          跨主题到期队列与最近活动总览';

export const HELP = `agenda — 跨主题的到期队列与最近活动总览。

用法：
  node .agents/scripts/main.mjs srs agenda [--topic <slug>] [--workspace <目录>]

参数：
  --topic <slug>  只看指定主题；缺省遍历工作区全部主题。

行为（只读）：
  对每个主题读取 state、reviews、sessions，计算到期卡片、逾期数量、新卡数量、
  今日创建卡片、最近 24h 内复习过的卡片，以及最后活动时间。

输出：
  now, tz, sinceLastActivity, topics[]
  topics[] 元素：topic, name, due[], overdue[], newCount, learnedToday[],
                 learnedRecently[], lastActivity
  due[] 元素：card, concept, conceptName, retr, overdueDays, due（按 retr 升序，未知置后）`;

export function run(positionals, flags, workspace) {
  const info = nowInfo();
  const today = info.date;
  const slugs = flags.topic ? [assertSlug(flags.topic, 'topic')] : listTopics(workspace);
  const topics = [];
  let globalLast = null;
  for (const slug of slugs) {
    const state = readState(workspace, slug);
    const reviews = readReviews(workspace, slug);
    const sessions = readSessions(workspace, slug);
    const due = dueItems(state, today);
    const overdue = due.filter((item) => item.overdueDays > 0);
    const cards = Object.values(state.cards);
    const newCount = cards.filter((card) => card.status === 'new').length;
    const learnedToday = cards.filter((card) => card.created === today).map((card) => card.id);
    const cutoff = Date.now() - 86400000;
    const learnedRecently = [...new Set(
      reviews.filter((review) => Date.parse(review.ts) >= cutoff).map((review) => review.card),
    )];
    let lastActivity = null;
    for (const review of reviews) if (!lastActivity || review.ts > lastActivity) lastActivity = review.ts;
    for (const session of sessions) if (!lastActivity || session.ts > lastActivity) lastActivity = session.ts;
    if (lastActivity && (!globalLast || lastActivity > globalLast)) globalLast = lastActivity;
    topics.push({
      topic: slug,
      name: state.name,
      due,
      overdue,
      newCount,
      learnedToday,
      learnedRecently,
      lastActivity,
    });
  }
  return {
    now: info.now,
    tz: info.tz,
    sinceLastActivity: formatSince(globalLast == null ? null : Date.now() - Date.parse(globalLast)),
    topics,
  };
}
