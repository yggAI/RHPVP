import { VERSION } from '@/game/version';

/** 版本徽标：所有页面右下角固定显示。 */
export default function VerBadge() {
  return <div className="g-ver-badge">v{VERSION}</div>;
}
