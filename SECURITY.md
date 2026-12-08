# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |

## Local-First Security Model

Masar runs locally on your machine:
- Core parsing, layout, graphing, and export features run entirely client-side with zero external telemetry.
- Local filesystem endpoints (`/api/check-path`, `/api/read-file`, `/api/write-file`, `/api/create-on-disk`, `/api/scaffold-tree`, `/api/save-asset`, `/api/read-asset`, `/api/scan-repo`, `/api/open-with`) bind to loopback (`127.0.1.79` / `localhost`) and enforce path containment within the user-linked base directory.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Instead, please report them privately using GitHub's **Security Advisories** (*Security → Advisories → Report a vulnerability*) at:
https://github.com/Yassine-Drira/Masar/security/advisories/new

Include:
1. A clear description of the vulnerability and potential impact
2. Steps to reproduce or a minimal proof of concept
3. Any suggested fix or mitigation if available

You can expect an acknowledgment within **72 hours** and status updates until the issue is resolved and disclosed responsibly.
