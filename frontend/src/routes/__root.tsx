import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode } from "react";
import { Brand } from "@/components/Brand";

import appCss from "../styles.css?url";

function PageNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="aurora-page inner-page flex flex-col">
      <header className="page-width nav-glass">
        <Brand />
      </header>
      <section className="page-width page-notice">
        <h1>{title}</h1>
        <div>{children}</div>
      </section>
    </main>
  );
}

function NotFoundComponent() {
  return (
    <PageNotice title="Page not found">
      <p className="text-muted-foreground">Error 404. This page doesn’t exist or has moved.</p>
      <Link to="/" className="action-button mt-6">
        Go home
      </Link>
    </PageNotice>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <PageNotice title="This page didn’t load">
      <p className="text-muted-foreground">Try refreshing the page or head back home.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="action-button"
        >
          Try again
        </button>
        <a href="/" className="glass-button">
          Go home
        </a>
      </div>
    </PageNotice>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "FLUENTORA — Speak better, one conversation at a time" },
      {
        name: "description",
        content:
          "Practice English in a voice conversation and get feedback on fluency, grammar, and vocabulary.",
      },
      { name: "author", content: "FLUENTORA" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Instrument+Sans:ital,wght@0,400..700;1,400..700&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,700&family=JetBrains+Mono:wght@400;500&display=swap",
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
