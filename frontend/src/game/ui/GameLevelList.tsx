import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router";
import { gameLevels, getOrbitTheme, DEFAULT_ORBIT_THEME } from "../catalog";
import { createLevelTrack, levelTitleWithVersion, type GameLevel } from "../core/GameLevel";
import { useBrowsingState } from "../../navigation/usePageNavigation";
import { Pagination } from "../../ui/Pagination";
import { pageBounds } from "../../ui/pageBounds";
import { AuthorFilter } from "./AuthorFilter";
import { allModels, createSongCatalog, songByline } from "./songCatalog";
import { RhythmCardPoster } from "./RhythmCardPoster";
import "./OrbitGame.css";

const musicLevels = gameLevels.filter(level => level.category !== "rhythm");
const rhythmLevels = gameLevels.filter(level => level.category === "rhythm");
const filterSongs = createSongCatalog(musicLevels);
const songsPerPage = 15;
const creatorModels = [...new Set(musicLevels.flatMap(level => level.creatorModel ? [level.creatorModel] : []))];
// Static catalog metadata: selecting a category must not rebuild every route.
const durations = new Map(musicLevels.map(level => {
  const seconds = Math.round(createLevelTrack(level).durationBeats * 60 / level.music!.recommendedBpm);
  return [level.id, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`];
}));

function ModelFilter({ value, songs, onChange }: {
  value: string; songs: readonly GameLevel[]; onChange: (value: string) => void;
}) {
  const options = [
    { id: allModels, label: "全部模型", count: songs.length },
    ...creatorModels.map(model => ({
      id: model, label: model, count: songs.filter(song => song.creatorModel === model).length,
    })),
  ];
  return <Select.Root value={value} onValueChange={onChange}>
    <Select.Trigger className="record-filter-trigger orbit-catalog-filter" aria-label="创作模型">
      <Select.Value /><Select.Icon asChild><ChevronDown size={16} aria-hidden="true" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content className="record-filter-menu orbit-catalog-menu" position="popper" align="end" sideOffset={6} collisionPadding={12}>
        <Select.Viewport>{options.map(option =>
          <Select.Item key={option.id} value={option.id} className="record-filter-option">
            <Select.ItemIndicator className="orbit-catalog-check"><Check size={16} aria-hidden="true" /></Select.ItemIndicator>
            <Select.ItemText>{option.label}</Select.ItemText>
            <span className="orbit-catalog-count" aria-hidden="true">{option.count}</span>
          </Select.Item>
        )}</Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>;
}

function LevelLink({ level, index }: { level: GameLevel; index: number }) {
  const byline = songByline(level);
  const theme = level.visualTheme ?? getOrbitTheme(DEFAULT_ORBIT_THEME);
  const image = theme?.material === "pixel" ? theme.pixelEnvironment : undefined;
  return <li>
    <Link className="orbit-level-link" to={`/game/${level.id}`} aria-label={`开始${levelTitleWithVersion(level)}`}
      aria-describedby={level.category === "rhythm" ? `level-info-${level.id}` : `artist-${level.id} level-info-${level.id}`}>
      {level.category === "rhythm" && level.exercise
        ? <RhythmCardPoster exercise={level.exercise} chapter={level.chapter} range={level.exampleRange} number={index + 1} />
        : image && <div className="orbit-level-art">
          <img src={image.image} alt="" loading="lazy" style={{ objectPosition: `${(image.cropX ?? .5) * 100}% ${(image.cropY ?? .5) * 100}%` }} />
        </div>}
      <div className="orbit-level-description">
        {level.category === "rhythm" ? <h3>{level.title}</h3> :
          <div className="orbit-song-heading" title={byline.full}>
            <h3>{level.title}</h3>
            <p className="orbit-level-artist" id={`artist-${level.id}`}>
              <span aria-hidden="true">{byline.text}</span><span className="sr-only">{byline.full}</span>
            </p>
          </div>}
        {level.category !== "rhythm" ? <p id={`level-info-${level.id}`} className="orbit-level-meta">
          <span>{durations.get(level.id)}</span>
          <span><span aria-hidden="true">·</span>{`${level.music!.recommendedBpm} BPM`}</span>
          {level.creatorModel && <span className="orbit-level-model"><span aria-hidden="true">·</span>{level.creatorModel}</span>}
        </p> : <p id={`level-info-${level.id}`}>{level.music && `${level.music.title} · `}{level.description}</p>}
      </div>
    </Link>
  </li>;
}

export default function GameLevelsPage() {
  const [category, setCategory] = useBrowsingState<"music" | "rhythm">("game:category", "music");
  const [query, setQuery] = useBrowsingState("game:song-query", "");
  const [author, setAuthor] = useBrowsingState("game:song-author", "");
  const [model, setModel] = useBrowsingState("game:creator-model", allModels);
  const [songPage, setSongPage] = useBrowsingState("game:song-page", 1);
  const searchInput = useRef<HTMLInputElement>(null);
  const songList = useRef<HTMLUListElement>(null);
  const { songs: matchingSongs, authorOptions, levelsForModelFilter, searchCount } = filterSongs(query, author, model);
  const { page, pages, start, end } = pageBounds(matchingSongs.length, songPage, songsPerPage);

  function changeQuery(value: string) {
    setQuery(value);
    setSongPage(1);
  }

  function changePage(nextPage: number) {
    setSongPage(nextPage);
    if (nextPage === 1 || nextPage === pages) songList.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return <section className="design-system orbit-page orbit-levels" aria-labelledby="game-levels-heading">
    <title>游戏 · 节奏训练</title>
    <header className="orbit-heading"><h1 id="game-levels-heading">游戏</h1></header>
    <div className="orbit-catalog-toolbar">
      <div className="orbit-categories" role="group" aria-label="关卡分类">
        <button type="button" aria-pressed={category === "music"} onClick={() => setCategory("music")}>曲目</button>
        <button type="button" aria-pressed={category === "rhythm"} onClick={() => setCategory("rhythm")}>基础节奏</button>
      </div>
      {category === "music" && <Pagination page={page} pages={pages} onChange={changePage} label="曲目分页" compact
        showSinglePage={searchCount > songsPerPage} />}
      {category === "music" && <div className="orbit-song-tools">
        <AuthorFilter value={author} options={authorOptions} onChange={value => {
          setAuthor(value);
          setSongPage(1);
        }} />
        {creatorModels.length > 0 && <ModelFilter value={model} songs={levelsForModelFilter} onChange={value => {
          setModel(value);
          setSongPage(1);
        }} />}
        <div className="orbit-song-search" role="search">
          <Search size={17} aria-hidden="true" />
          <input ref={searchInput} type="search" aria-label="搜索歌名或作者" placeholder="搜索歌名或作者" value={query}
            onChange={event => changeQuery(event.target.value)} />
          {query && <button type="button" aria-label="清除曲目搜索" onClick={() => {
            changeQuery("");
            searchInput.current?.focus();
          }}><X size={16} aria-hidden="true" /></button>}
        </div>
      </div>}
    </div>
    <section hidden={category !== "music"} className="orbit-level-group orbit-level-group--music" aria-labelledby="music-levels-heading">
      <h2 id="music-levels-heading" className="sr-only">曲目</h2>
      <p role="status" className={matchingSongs.length ? "sr-only" : "orbit-song-empty"}>
        {(query.trim() || author || model !== allModels) && (matchingSongs.length ? `找到 ${matchingSongs.length} 个曲目关卡` : "没有找到匹配的曲目")}
      </p>
      <ul ref={songList} tabIndex={-1} className="orbit-level-list">
        {matchingSongs.slice(start, end).map((level, index) => <LevelLink key={level.id} level={level} index={index} />)}
      </ul>
    </section>
    <section hidden={category !== "rhythm"} className="orbit-level-group orbit-level-group--rhythm" aria-labelledby="rhythm-levels-heading">
      <h2 id="rhythm-levels-heading" className="sr-only">基础节奏</h2>
      <ol className="orbit-level-list">{rhythmLevels.map((level, index) => <LevelLink key={level.id} level={level} index={index} />)}</ol>
    </section>
  </section>;
}
