const steps = [
  {
    title: "Describe",
    body: "Write one sentence about the app you want inside Nextcloud.",
  },
  {
    title: "Preview",
    body: "Nächste generates the app and runs it in a throwaway Nextcloud sandbox.",
  },
  {
    title: "Install",
    body: "Ship it to your own Nextcloud with the companion connector app.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-12 px-6 py-24">
      <header className="flex flex-col gap-5">
        <p className="font-mono text-sm uppercase tracking-widest text-sky-600">
          Open source · AGPL-3.0
        </p>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Nächste: build Nextcloud apps from a sentence
        </h1>
        <p className="max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
          Describe the app in plain English. Get a working Nextcloud app you can
          preview, download and install.
        </p>
      </header>

      <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800"
          >
            <span className="font-mono text-sm text-zinc-500">0{i + 1}</span>
            <h2 className="mt-2 font-medium">{step.title}</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {step.body}
            </p>
          </li>
        ))}
      </ol>

      <a
        href="https://github.com/martins-ngene/naechste"
        className="w-fit rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        View on GitHub
      </a>
    </main>
  );
}
