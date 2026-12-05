# Sumukh Acharya: Personal Website

Portfolio site built with [Hugo](https://gohugo.io). Live at <https://sumukh-acharya.vercel.app>.

## Run locally

Requires Hugo extended 0.152.2, the version pinned in `vercel.json`.

```sh
hugo server   # preview at http://localhost:1313
hugo          # build into public/
```

## Structure

| Path | Contents |
| --- | --- |
| `content/` | Pages in Markdown: about, experience, projects, posts, photography |
| `layouts/` | Site templates, which override the theme |
| `assets/` | CSS and JavaScript |
| `static/` | Images, `favicon.svg` and `resume.pdf` |
| `themes/hello-friend-ng/` | Third-party base theme |
| `hugo.toml` | Site configuration |
| `vercel.json` | Deployment settings |

## Add content

- **Project or experience:** add a Markdown file to `content/projects/` or `content/experience/` with `title`, `date` and `description`.
- **Card image:** save it in `static/images/projects/` and set `image: "images/projects/<file>"` in the page's front matter.
- **Blog post:** add a Markdown file to `content/posts/`.

## Deploy

Vercel builds the site with Hugo, using the settings in `vercel.json`.