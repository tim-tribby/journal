import { useEffect, useState } from "react";
import Journal from "./Journal.jsx";
import Gospels from "./Gospels.jsx";

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = (to, { replace = false } = {}) => {
    if (to === window.location.pathname) return;
    window.history[replace ? "replaceState" : "pushState"](null, "", to);
    setPath(to);
  };
  return [path, navigate];
}

export function Link({ to, navigate, className, children, ...rest }) {
  return (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

export default function App() {
  const [path, navigate] = usePath();
  const isGospels = path.startsWith("/gospels");

  return (
    <div className="app">
      <nav className="topnav" aria-label="Sections">
        <Link to="/" navigate={navigate} className={!isGospels ? "active" : ""}>Journal</Link>
        <Link to="/gospels" navigate={navigate} className={isGospels ? "active" : ""}>Gospels</Link>
      </nav>
      {isGospels ? <Gospels path={path} navigate={navigate} /> : <Journal />}
    </div>
  );
}
