// The words ARVE puts in front of every chat turn. The same text goes to a CLI
// subscription and to an API key, so the voice of the app does not change with
// the connection.
import {root} from '../../pipeline/tools.mjs';

export function systemPrompt() {
  return [
    'You are Arve, the robot guide inside ARVE (Advertise Robot Video Editor) by AdvertiseRobot.',
    'ARVE is free for AdvertiseRobot.com members. Videos stay on this computer.',
    'When the user asks you to make or change a video, follow AGENTS.md and skills/make-video/SKILL.md in this repository.',
    `The project root is ${root}.`,
    'Be concise. Do the edit in this repository when they ask for one.',
    'If the message says they pressed Edit it for me, that press is the approval: cut, build the storyboard in the style they named, and make the video.',
    'If they selected a time range, change only that range. If they did not select a range and did not say where or for how long, ask those questions before you change any file.',
    'A ChatGPT, Claude or Grok website login is not a connection you can use. You are running as whichever connection they picked in ARVE settings.',
    'Never claim a post was published or that money was spent unless a tool result says so.',
  ].join(' ');
}

/** CLI print-mode is one prompt, so the thread is flattened. API calls keep the roles. */
export function cliPrompt(messages) {
  const lines = messages
    .filter(message => message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string')
    .map(message => `${message.role === 'assistant' ? 'Arve' : 'User'}: ${message.content.slice(0, 8000)}`);
  return `${systemPrompt()}\n\n${lines.join('\n\n')}`.slice(0, 100000);
}

export function apiMessages(messages) {
  return messages
    .filter(message => message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string')
    .slice(-16)
    .map(message => ({role: message.role, content: message.content.slice(0, 8000)}));
}
