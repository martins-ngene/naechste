import { Builder } from "@/components/builder";

const steps = [
  { title: "Describe", body: "Write a sentence or two about the app you want inside Nextcloud." },
  { title: "Preview", body: "See it at once, then run the real app in a throwaway Nextcloud." },
  { title: "Ship", body: "Download it, push it to GitHub or install it into your own Nextcloud." },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-16">
      <header className="flex max-w-3xl flex-col gap-4">
        <p className="font-mono text-sm uppercase tracking-widest text-sky-600">Open source · AGPL-3.0</p>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Nächste: build Nextcloud apps from a sentence
        </h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          Describe the app in plain English. Get a working Nextcloud app you can preview, download and install.
        </p>
      </header>

      <ol className="grid max-w-3xl gap-3 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
            <span className="font-mono text-xs text-zinc-500">0{i + 1}</span>
            <h2 className="mt-1 font-medium">{step.title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{step.body}</p>
          </li>
        ))}
      </ol>

      <Builder />

      <footer className="mt-auto flex flex-wrap gap-4 border-t border-zinc-200 pt-6 text-sm text-zinc-500 dark:border-zinc-800">
        <a href="https://github.com/martins-ngene/naechste" className="hover:text-zinc-800 dark:hover:text-zinc-200">
          Source on GitHub
        </a>
        <a
          href="https://github.com/martins-ngene/naechste/tree/main/nextcloud-app/naechste_connector"
          className="hover:text-zinc-800 dark:hover:text-zinc-200"
        >
          Nächste Connector
        </a>
        <span>Generated apps are yours to license and publish.</span>
      </footer>
    </main>
  );
}
