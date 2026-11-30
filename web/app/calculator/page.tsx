import type { Metadata } from "next";
import { Calculator } from "@/components/Calculator";

export const metadata: Metadata = { title: "Points calculator" };

export default function CalculatorRoute() {
  return (
    <>
      <header className="page-head">
        <h1>Points calculator</h1>
        <p className="hero-sub">Type in a performance to see its SIC points, worked out step by step with the 2027 rules.</p>
      </header>
      <Calculator />
    </>
  );
}
