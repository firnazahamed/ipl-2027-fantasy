import Link from "next/link";

export default function NotFound() {
  return (
    <header className="page-head">
      <h1>Not in the scorebook</h1>
      <p className="hero-sub">That page doesn't exist. <Link href="/">Go to the table</Link>.</p>
    </header>
  );
}
