import { ConfirmationProvider } from "./ui/ConfirmationProvider";
import { PlaybackContext, PlaybackGroup } from "./practice/PlaybackGroup";
import { Suspense, useEffect, useState } from "react";
import { routeModules, preloadDestination, preloadLinkIntent } from "./navigation/routeModules";
import { LoadingPlaceholder } from "./ui/LoadingPlaceholder";
import { Route, Routes, useLocation } from "react-router";
import Assistant from "./assistant/Assistant";
import { useConversationRoute } from "./assistant/useConversationRoute";
import SiteNavigation from "./navigation/SiteNavigation";
import NotFoundPage from "./pages/NotFoundPage";
import { PageNavigation } from "./navigation/PageNavigation";
import { conversationRoute, pageMountKey, useNavigationPresentation } from "./navigation/usePageNavigation";
import "./App.css";
import "./design-system.css";

// 题库和训练代码进入对应页面后再加载。
const PracticePage = routeModules.practice.Component;
const RandomPracticePage = routeModules.random.Component;
const PresetPracticePage = routeModules.preset.Component;
const CustomPracticePage = routeModules.custom.Component;
const SettingsPage = routeModules.settings.Component;
const PracticeRecordsPage = routeModules.records.Component;
const GameLevelsPage = routeModules.game.Component;
const RhythmGamePage = routeModules.gameLevel.Component;
const AboutPage = routeModules.about.Component;

function App() {
  const [playback] = useState(() => new PlaybackGroup());
  return <ConfirmationProvider><PlaybackContext value={playback}><PageNavigation><AppShell /></PageNavigation></PlaybackContext></ConfirmationProvider>;
}

function AppShell() {
  const { pathname, key } = useLocation();
  useEffect(() => { void preloadDestination(pathname); }, [pathname]);
  useNavigationPresentation();
  const conversation = useConversationRoute();

  return (
    <div className="site-shell" onPointerOver={preloadLinkIntent} onFocusCapture={preloadLinkIntent} onPointerDownCapture={preloadLinkIntent}>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <SiteNavigation assistantPath={conversation.path} />
      <main id="main-content" tabIndex={-1}>
        {/* 稳定的加载边界让路由过渡保留正文；只重建页面以隔离训练、编辑状态。 */}
        <Suspense
          fallback={
            <LoadingPlaceholder />
          }
        >
          <Assistant route={conversation} />
          <Routes key={pageMountKey(pathname, key)}>
            <Route path="/game" element={<GameLevelsPage />} />
            <Route path="/game/:levelId" element={<RhythmGamePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/records" element={<PracticeRecordsPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/" element={null} />
            <Route path={conversationRoute} element={null} />
            <Route path="/practice" element={<PracticePage />} />
            <Route path="/preset" element={<PresetPracticePage />} />
            <Route
              path="/preset/:questionId"
              element={<PresetPracticePage />}
            />
            <Route path="/random" element={<RandomPracticePage />} />
            <Route path="/random/:mode" element={<RandomPracticePage />} />
            <Route
              path="/custom"
              element={<CustomPracticePage />}
            />
            <Route
              path="/custom/:mode"
              element={<CustomPracticePage />}
            />
            <Route
              path="/custom/:mode/new"
              element={<CustomPracticePage />}
            />
            <Route
              path="/custom/:mode/:exerciseId"
              element={<CustomPracticePage />}
            />
            <Route
              path="/custom/:mode/:exerciseId/edit"
              element={<CustomPracticePage />}
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default App;
