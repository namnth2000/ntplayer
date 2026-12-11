const symbols = {
  home: "home",
  search: "search",
  sort: "sort",
  library: "library_music",
  heart: "favorite",
  plus: "add",
  settings: "settings",
  music: "music_note",
  disc: "album",
  list: "format_list_bulleted",
  playlist: "queue_music",
  play: "play_arrow",
  pause: "pause",
  next: "skip_next",
  prev: "skip_previous",
  shuffle: "shuffle",
  repeat: "repeat",
  repeatOne: "repeat_one",
  arrow: "arrow_forward",
  right: "chevron_right",
  left: "chevron_left",
  up: "expand_less",
  down: "expand_more",
  close: "close",
  folder: "folder_open",
  file: "description",
  more: "more_horiz",
  trash: "delete",
  edit: "edit",
  install: "download",
  check: "check",
  expand: "fullscreen"
};

export function icon(name) {
  if (!Object.hasOwn(symbols, name)) return "";
  return '<span class="material-icon" aria-hidden="true">' + symbols[name] + "</span>";
}
