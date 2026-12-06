/** A small gold cup: marks a title. Decorative; the text beside it says what was won. */
export function Trophy({ size = 14 }: { size?: number }) {
  return (
    <svg className="trophy" viewBox="0 0 16 16" width={size} height={size} aria-hidden>
      <path d="M4 2h8v3.2a4 4 0 0 1-8 0V2Z" fill="currentColor" />
      <path d="M4 3.2H2.2v1.2A2.6 2.6 0 0 0 4.3 7M12 3.2h1.8v1.2A2.6 2.6 0 0 1 11.7 7" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M7 9h2v2.6H7zM5 12.4h6V14H5z" fill="currentColor" />
    </svg>
  );
}
