# Nächste: build Nextcloud apps from a sentence

> Draft write-up. Fill in the demo link and numbers from a real run before
> publishing.

## The problem

Nextcloud has a healthy App Store, but writing a first app is a steep climb.
Before anything shows up on screen you need the app skeleton, `info.xml`,
routes, controllers, database migrations, a Vue frontend with its build
toolchain, and a local Nextcloud to try it in. Most small internal tools
(a leave tracker, an equipment log, a reading list) never get built because
that setup costs more than the tool is worth.

## What Nächste does

You describe the app in a sentence. Nächste:

1. turns the sentence into an **app spec**, a small validated JSON
   description of entities, fields and views;
2. renders a complete Nextcloud app from that spec with reviewed templates:
   PHP backend, OCS API, migration, and a prebuilt Vue 3 frontend;
3. shows the app instantly in the browser, and runs the real app in a
   throwaway Nextcloud on Fly.io when you want to click through it;
4. takes changes in plain words (“add a due date field”): the model
   updates the spec, the templates render the app again, and the app id
   stays the same so a reinstall updates it in place;
5. lets you download it, push it to a new GitHub repository, or install it
   into your own Nextcloud through a small connector app.

Demo: _link_

## Design decisions

**The model never writes code.** It only writes the spec, which is checked
against a schema with one repair attempt. Every line of PHP comes from a
template, so generated apps always have the same structure, pass `php -l` and
Nextcloud's `info.xsd`, and cannot contain code the model made up. The trade
is range: Nächste builds data apps (records, lists, forms, a dashboard
widget), not arbitrary software. That covers a lot of what teams actually
need, and the output is ordinary code you can keep editing.

**One prebuilt frontend.** The Vue frontend is the same for every app and
reads the entities and fields from the page's initial state. Generated apps
install without running npm, which is what makes the sandbox and the
connector fast.

**Previews on Fly Machines.** Each preview is one Machine running a
pre-installed Nextcloud image. The app travels inside the Machine config, so
there is no registry or bucket step, and Machines destroy themselves when the
time runs out.

**The connector talks to the browser, not the server.** Each Nextcloud
generates its own key. The browser signs the install request (HMAC-SHA256
over a timestamp, a one-time nonce and the body) and sends it straight to the
user's Nextcloud. That means a Nextcloud on `localhost` or a home network
works, and the Nächste server never holds anyone's key. The connector only
replaces apps it installed itself, never shipped or App Store apps.

**Publishing stays with the author.** App Store pre-checks run on the files
and list what blocks publishing and what to fix, but registering the app id,
signing the release and uploading it are left to the developer.

## Stack

Next.js 16 (App Router) on Vercel, OpenAI structured outputs for the spec,
TypeScript templates for rendering, Fly Machines for previews, and a PHP
Nextcloud app for the connector. Everything is AGPL-3.0-or-later.

## What's next

- More field types and relations between entities
- Sharing records with other Nextcloud users and groups
- Editing the spec visually instead of as JSON
- A one-click App Store release flow once signing can be done safely
