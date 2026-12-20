import { Link } from "@tanstack/react-router";

export function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/favicon.svg" width="35" height="35" alt="" />
      FLUENTORA
    </Link>
  );
}
