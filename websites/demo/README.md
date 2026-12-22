# Website editor demo

A demo copy of the South West Sites Studio editor for visitors to mahda.com.au/websites/.

- Copied from `zyphersworld/warrnambool-sites` at commit 8b53b8f (PR #11), folders kept in the same
  layout so the relative paths work unchanged: `studio-lab/` (studio, sing, motion, shaders, document),
  `src/lib/color.mjs` and `clients/examples/business.json` (the made-up Breakwater Bikes).
- Changes from the source: the yellow "Demo" notice and page title in `studio-lab/studio/index.html`, and `studio-lab/motion/motion.css` cut down to the two rules the studio uses (the full file is the motion lab page's own stylesheet, and its `.stage` rule covers the studio).
- Nothing is sent to any server. Edits stay in the visitor's browser (IndexedDB) and Save .sing downloads a file.
- To update: copy the same files again from warrnambool-sites and re-add the notice.
