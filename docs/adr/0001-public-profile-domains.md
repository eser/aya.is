# Serve custom domains as public profiles

- Status: accepted

## Context and Problem Statement

Profile owners want to combine their own JavaScript with AYA menus, Markdown, YouTube and PDF viewers.
An opaque sandbox prevents some players from loading. Giving the page its origin also gives author scripts
access to storage on that host.

## Considered Options

- Retain the opaque sandbox and link to media.
- Replace media pages with a fixed document and omit author scripts.
- Keep custom domains public and reserve authenticated features for the application origin.

## Decision Outcome

Serve anonymous profile routes on registered domains, including the standard AYA profile when no template
is published. Run OAuth callbacks and account operations on configured application origins. Public API
reads from registered domains discard credentials. The public renderer clears legacy AYA login keys before
author markup and loads only the scripts covered by its content security policy.

A published template can use the same viewers as the application. The editor preview stays sandboxed.
Use the CLI preview or a public domain to verify interactive media. External PDF hosts must allow browser
reads. The limited Speaker Deck relay only serves slides referenced by the public story.
