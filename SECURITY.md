# Security policy

The Nächste connector installs code into a Nextcloud server, so security
reports matter here.

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub security advisories](https://github.com/martins-ngene/naechste/security/advisories/new),
not in public issues. You will get a reply within 3 working days.

## Supported versions

| Part | Supported |
| --- | --- |
| `main` (web app, generator, sandbox) | Yes |
| `naechste_connector` 0.1.x | Yes |

## In scope

- The connector's install API: request signatures, replay protection, file
  path checks and which apps it may replace
- PHP and JavaScript produced by the generator templates
- The web app: the GitHub sign-in cookie, rate limits and preview access
- The preview sandbox image in `packages/sandbox/image`

## Out of scope

- Apps you change by hand after generating them
- Denial of service through volume alone; the hosted version is rate
  limited
