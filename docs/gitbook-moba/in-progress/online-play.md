---
description: "Two to ten browsers in one match, as a test."
---

# Online play

{% hint style="warning" %}
A test for developers, in review. There is no public server to join. Follow it in
[pull request 17](https://github.com/BenMaehaelOQ/TCGT-FE/pull/17).
{% endhint %}

## What works

Two to ten players share one match, on open ground instead of the three-lane map. They can move and throw **Fireball**.
The server decides what happens, so a changed browser can't invent hits or health.

Your own fighter moves at once. Everyone else is shown a tenth of a second late, so that they move smoothly.

## Try it on your computer

You need Node.js 20 or newer and the code from pull request 17. In the `cog-works` folder:

```bash
npm install
npm run online
```

Open the address it prints in two browser windows.

## What is missing

* Testing over the real internet and on phones. So far, everything ran on one machine with a pretended delay.
* The three-lane map, towers, creatures and the other spells.
* Accounts, finding a match, and returning after a lost connection.
