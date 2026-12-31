#!/usr/bin/env node
// Prints the link to a page of this folder's dashboard, starting the dashboard first when it is not running.
//   npm run link                         the dashboard
//   npm run link <project>               the project's storyboard page
//   npm run link <project> review        the finished video's review page (or: storyboard, draft)
// Always take links from here. The dashboard is usually on port 4600, but it moves to the next free port when another
// program has that one, so a remembered port number can open someone else's page.
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './check.mjs';
import {ensureDashboard} from './editor-url.mjs';

const PAGES = {storyboard: 'pipeline/storyboard/', review: 'pipeline/review/', draft: 'pipeline/draft/'};

try {
  const [project, page = 'storyboard'] = process.argv.slice(2);
  if (project && !/^[a-z0-9-]+$/.test(project)) throw Error('Usage: npm run link [<project> [storyboard|review|draft]]');
  if (project && !PAGES[page]) throw Error(`No page "${page}". Pages: ${Object.keys(PAGES).join(', ')}.`);
  if (project && !existsSync(join(root, 'projects', project))) throw Error(`No project "${project}" in projects/.`);
  const port = await ensureDashboard();
  console.log(`http://localhost:${port}/` + (project ? `${PAGES[page]}?project=${project}` : 'dashboard/'));
} catch (error) { console.error(error.message); process.exitCode = 1; }
