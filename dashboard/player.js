// Custom playback controls that sit under the picture, never on top of it.
export function mountPlayer(video) {
  video.controls = false;
  video.removeAttribute('controls');
  const bar = document.createElement('div');
  bar.className = 'play-bar';
  const play = document.createElement('button');
  play.type = 'button';
  play.textContent = 'Play';
  const seek = document.createElement('input');
  seek.type = 'range';
  seek.min = '0';
  seek.step = '0.05';
  seek.value = '0';
  const time = document.createElement('span');
  time.textContent = '0:00';
  bar.append(play, seek, time);
  video.after(bar);
  const stamp = seconds => {
    const whole = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  };
  const sync = () => {
    seek.max = String(video.duration || 0);
    if (document.activeElement !== seek) seek.value = String(video.currentTime || 0);
    time.textContent = `${stamp(video.currentTime)} / ${stamp(video.duration)}`;
    play.textContent = video.paused ? 'Play' : 'Pause';
  };
  play.addEventListener('click', () => { if (video.paused) video.play(); else video.pause(); });
  seek.addEventListener('input', () => { video.currentTime = Number(seek.value); });
  video.addEventListener('timeupdate', sync);
  video.addEventListener('loadedmetadata', sync);
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
}
