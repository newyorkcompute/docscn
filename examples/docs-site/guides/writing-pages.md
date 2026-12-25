# Writing pages

Pages use GitHub-flavored Markdown.

## Links and images

Link to files the way you would in a repository. docscn turns
`[Publish](../getting-started.md#publish-a-folder)` into
[a link to that page](../getting-started.md#publish-a-folder), and warns you
about links that go nowhere when you publish.

## Code

```ts
export function greet(name: string) {
  return `Hello, ${name}`;
}
```

## Tables and task lists

| Feature       | Supported |
| ------------- | --------- |
| Tables        | Yes       |
| Task lists    | Yes       |
| Footnotes[^1] | Yes       |

- [x] Write a page
- [ ] Publish it

<details>
<summary>What about HTML?</summary>

Safe HTML such as `<details>` works. Scripts, styles, and embeds are removed.

</details>

[^1]: Like this one.
