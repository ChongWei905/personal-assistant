type Props = {
  days: number;
  celebrate?: boolean;
};

export function StreakBadge({ days, celebrate }: Props): JSX.Element {
  return (
    <section className={`streak card ${celebrate ? "streak--celebrate" : ""}`}>
      <p>连续使用</p>
      <strong>{days} 天</strong>
      <small>保持节奏，今天也加一分</small>
      <div className="streak__spark" aria-hidden="true" />
    </section>
  );
}
