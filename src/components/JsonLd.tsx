export function JsonLd({ data }: { data: unknown }) {
  const payload = Array.isArray(data) ? data : [data];
  return (
    <>
      {payload.map((node, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(node) }}
        />
      ))}
    </>
  );
}
