interface Props {
  title: string;
  description: string;
}

export default function ComingSoonPanel({ title, description }: Props) {
  return (
    <div>
      <h2 className="panel-title">{title}</h2>
      <section className="empty-state">
        <h2>Coming soon</h2>
        <p>{description}</p>
      </section>
    </div>
  );
}