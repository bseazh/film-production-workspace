function CellInput({ value, onCommit, type = "text", className = "", placeholder = "", multiline = false }) {
  const normalized = value == null ? "" : String(value);
  const [v, setV] = useState(normalized);
  const [editing, setEditing] = useState(false);
  const prevRef = useRef(normalized);
  if (prevRef.current !== normalized) {
    prevRef.current = normalized;
    setV(normalized);
    // If an external update arrives while editing, exit edit mode to avoid stale state
    if (editing) setEditing(false);
  }
  const commit = (val) => {
    const cur = val !== undefined ? val : v;
    if (cur !== normalized) onCommit(cur);
    setEditing(false);
  };
  const cancel = () => { setV(normalized); setEditing(false); };

  // Non-text types (date, number…): same double-click-to-edit pattern
  if (type !== "text") {
    if (!editing) {
      return (
        <div
          className={`cell-input cell-display ${className}`}
          tabIndex={-1}
          onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
          title="双击编辑"
        >
          {v || <span className="cell-placeholder">{placeholder}</span>}
        </div>
      );
    }
    return (
      <input
        className={`cell-input ${className}`}
        type={type}
        value={v}
        placeholder={placeholder}
        autoFocus
        onChange={(e) => setV(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); cancel(); }
          if (e.key === "Enter") { e.stopPropagation(); e.target.blur(); }
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    );
  }

  // Multiline text
  if (multiline) {
    const contentRows = Math.max(v.split("\n").length, Math.ceil(v.length / 22));
    const rows = Math.min(contentRows, 8);
    if (!editing) {
      return (
        <div
          className={`cell-input cell-textarea cell-textarea-closed cell-multiline-display ${className}`}
          tabIndex={-1}
          onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
          title="双击编辑"
        >
          {v || <span className="cell-placeholder">{placeholder}</span>}
        </div>
      );
    }
    return (
      <textarea
        className={`cell-input cell-textarea cell-textarea-open ${className}`}
        value={v}
        placeholder={placeholder}
        rows={rows}
        autoFocus
        onChange={(e) => setV(e.target.value)}
        onBlur={(e) => { commit(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.stopPropagation(); cancel(); }
          // Enter（无修饰键）保存；Shift+Enter 换行；Cmd/Ctrl+Enter 也保存
          if (e.key === "Enter" && ((!e.shiftKey && !e.metaKey && !e.ctrlKey) || e.metaKey || e.ctrlKey)) {
            e.preventDefault(); e.stopPropagation(); commit();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    );
  }

  // Single-line text
  if (!editing) {
    return (
      <div
        className={`cell-input cell-display ${className}`}
        tabIndex={-1}
        onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        title="双击编辑"
      >
        {v || <span className="cell-placeholder">{placeholder}</span>}
      </div>
    );
  }
  return (
    <input
      className={`cell-input ${className}`}
      type="text"
      value={v}
      placeholder={placeholder}
      autoFocus
      onChange={(e) => setV(e.target.value)}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); cancel(); }
        if (e.key === "Enter") { e.stopPropagation(); e.target.blur(); }
      }}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

function StatusPill({ value, onChange, defaultActualDate }) {
  const v = value || "未拍";
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const ref = useRef(null);

  const recompute = () => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setRect({ left: r.left, top: r.bottom + 4 });
  };

  useEffect(() => {
    if (!open) return;
    recompute();
    const onDoc = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = () => recompute();
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  return (
    <Fragment>
      <span
        ref={ref}
        className={`status-pill ${statusClass(v)} ${open ? "open" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        title={`${v} — 点击选择`}
      >
        <span className="dot"></span>{v}
        <span className="status-caret">▾</span>
      </span>
      {open && rect && (
        <div className="status-menu" style={{ left: rect.left, top: rect.top }}>
          {STATUS_OPTIONS.map((opt) => (
            <Fragment key={opt.value}>
              {opt.divider && <div className="status-menu-divider" />}
              <div
                className={`status-menu-item ${opt.className} ${opt.value === v ? "active" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  if (opt.value !== v) onChange(opt.value, defaultActualDate);
                }}
              >
                <span className="dot"></span>
                <span className="label-zh">{opt.label}</span>
                {opt.en && <span className="label-en">{opt.en}</span>}
                {opt.value === v && <span className="status-menu-check">✓</span>}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </Fragment>
  );
}

// 大计划 banner 上的标签选择器
function BannerTagPicker({ tags, currentTag, onSelect, dispatch }) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState(null);
  const [mgrOpen, setMgrOpen] = useState(false);
  const ref = useRef(null);

  const recompute = () => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setRect({ left: r.left, top: r.bottom + 4 });
  };

  useEffect(() => {
    if (!open) return;
    recompute();
    const onDoc = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = () => recompute();
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  return (
    <Fragment>
      <span
        ref={ref}
        className={`banner-tag ${currentTag ? "has-tag" : "no-tag"} ${open ? "open" : ""}`}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        onMouseDown={(e) => e.stopPropagation()}
        onDragStart={(e) => e.stopPropagation()}
        style={currentTag ? {
          color: currentTag.color,
          borderColor: currentTag.color,
          background: `${currentTag.color}14`,
        } : null}
        title={currentTag ? `分组:${currentTag.name} — 点击修改` : "点击选择分组(A组/B组/小分队)"}
      >
        {currentTag ? (
          <Fragment>
            <span className="banner-tag-dot" style={{ background: currentTag.color }} />
            {currentTag.name}
          </Fragment>
        ) : (
          <Fragment><span className="banner-tag-plus">+</span> 分组</Fragment>
        )}
      </span>
      {open && rect && ReactDOM.createPortal(
        <div className="tag-menu" style={{ left: rect.left, top: rect.top }}>
          <div
            className={`tag-menu-item tag-menu-none ${!currentTag ? "active" : ""}`}
            onMouseDown={(e) => {
              e.preventDefault(); e.stopPropagation();
              setOpen(false);
              if (currentTag) onSelect(null);
            }}
          >
            <span className="tag-menu-dot tag-menu-dot-none" />
            <span className="tag-menu-name">无分组</span>
            {!currentTag && <span className="tag-menu-check">✓</span>}
          </div>
          {tags.length > 0 && <div className="tag-menu-divider" />}
          {tags.map((t) => (
            <div
              key={t.id}
              className={`tag-menu-item ${currentTag && currentTag.id === t.id ? "active" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault(); e.stopPropagation();
                setOpen(false);
                if (!currentTag || currentTag.id !== t.id) onSelect(t.id);
              }}
              style={currentTag && currentTag.id === t.id
                ? { background: `${t.color}14`, color: t.color } : null}
            >
              <span className="tag-menu-dot" style={{ background: t.color }} />
              <span className="tag-menu-name">{t.name}</span>
              {currentTag && currentTag.id === t.id && <span className="tag-menu-check">✓</span>}
            </div>
          ))}
          <div className="tag-menu-divider" />
          <div
            className="tag-menu-item tag-menu-manage"
            onMouseDown={(e) => {
              e.preventDefault(); e.stopPropagation();
              setOpen(false);
              setMgrOpen(true);
            }}
          >
            <span className="tag-menu-dot tag-menu-dot-none">⚙</span>
            <span className="tag-menu-name">管理分组…</span>
          </div>
        </div>,
        document.body
      )}
      {mgrOpen && ReactDOM.createPortal(
        <TagManagerModal
          tags={tags}
          dispatch={dispatch}
          onClose={() => setMgrOpen(false)}
        />,
        document.body
      )}
    </Fragment>
  );
}

// 标签管理模态框 — 增删改
function TagManagerModal({ tags, dispatch, onClose }) {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(TAG_COLOR_PALETTE[0]);

  const onAdd = () => {
    const name = newName.trim();
    if (!name) return;
    dispatch({ type: "TAG_ADD", name, color: newColor });
    setNewName("");
  };

  return (
    <div className="modal-backdrop" onClick={onClose} onMouseDown={(e) => e.stopPropagation()}>
      <div className="modal tag-manager-modal" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
        <h3>管理分组标签</h3>
        <p style={{ fontSize: 12, color: "var(--ink-3)" }}>用来标注每天属于 A 组、B 组、小分队等。可重命名、改色、删除;删除后已用此标签的天会变成"无分组"。</p>

        <div className="tag-mgr-list">
          {tags.length === 0 ? (
            <div className="tag-mgr-empty">还没有标签 — 在下方添加第一个</div>
          ) : tags.map((t) => (
            <TagMgrRow key={t.id} tag={t} dispatch={dispatch} />
          ))}
        </div>

        <div className="tag-mgr-add">
          <span className="tag-mgr-add-label">新增:</span>
          <span className="tag-mgr-color-swatches">
            {TAG_COLOR_PALETTE.map((c) => (
              <span
                key={c}
                className={`tag-mgr-swatch ${newColor === c ? "active" : ""}`}
                style={{ background: c }}
                onClick={() => setNewColor(c)}
              />
            ))}
          </span>
          <input
            className="tag-mgr-input"
            type="text"
            value={newName}
            placeholder="标签名,如「武戏组」"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onAdd(); }}
            autoFocus
          />
          <button className="icon-btn primary" disabled={!newName.trim()} onClick={onAdd}>
            添加
          </button>
        </div>

        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>关闭</button>
        </div>
      </div>
    </div>
  );
}

function TagMgrRow({ tag, dispatch }) {
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState(tag.color);
  const [editing, setEditing] = useState(false);

  useEffect(() => { setName(tag.name); setColor(tag.color); }, [tag.id, tag.name, tag.color]);

  const commit = () => {
    const trimmed = name.trim();
    const patch = {};
    if (trimmed && trimmed !== tag.name) patch.name = trimmed;
    if (color !== tag.color) patch.color = color;
    if (Object.keys(patch).length > 0) {
      dispatch({ type: "TAG_UPDATE", tagId: tag.id, patch });
    }
    setEditing(false);
  };

  return (
    <div className="tag-mgr-row">
      <span className="tag-mgr-color-swatches inline">
        {TAG_COLOR_PALETTE.map((c) => (
          <span
            key={c}
            className={`tag-mgr-swatch ${color === c ? "active" : ""}`}
            style={{ background: c }}
            onClick={() => { setColor(c); dispatch({ type: "TAG_UPDATE", tagId: tag.id, patch: { color: c } }); }}
          />
        ))}
      </span>
      <input
        className="tag-mgr-input"
        type="text"
        value={name}
        onChange={(e) => { setName(e.target.value); setEditing(true); }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
      />
      <button
        className="icon-btn tag-mgr-delete"
        onClick={() => {
          if (confirm(`删除标签「${tag.name}」?所有用此标签的天会变成"无分组"。`)) {
            dispatch({ type: "TAG_DELETE", tagId: tag.id });
          }
        }}
        title="删除标签"
      >×</button>
    </div>
  );
}

function ConfirmModal({ title, message, options, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="modal-actions">
          {options.map((opt, i) => (
            <button
              key={i}
              className={`icon-btn ${opt.primary ? "primary" : ""} ${opt.danger ? "danger" : ""}`}
              onClick={() => { opt.onSelect && opt.onSelect(); onClose(); }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function BigPlanExportModal({ schedule, onExport, onClose }) {
  const [mode, setMode] = useState("all");
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const groupDates = useMemo(() => {
    const dates = (schedule.groups || [])
      .map((g) => g.date)
      .filter(Boolean)
      .sort();
    return [...new Set(dates)];
  }, [schedule.groups]);

  const [startDate, setStartDate] = useState(() => groupDates[0] || "");

  const handleExport = async () => {
    setLoading(true);
    setError(null);
    try {
      await onExport({ mode, startDate: mode === "range" ? startDate : undefined, days: mode === "range" ? days : undefined });
      onClose();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal bp-export-modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 16 }}>导出大计划</h3>

        <div className="bp-export-mode-cards">
          <div
            className={`bp-export-mode-card ${mode === "all" ? "selected" : ""}`}
            onClick={() => setMode("all")}
          >
            <div className="bp-export-mode-title">全部导出</div>
            <div className="bp-export-mode-desc">所有已排期天组 + 未排期分区</div>
          </div>
          <div
            className={`bp-export-mode-card ${mode === "range" ? "selected" : ""}`}
            onClick={() => setMode("range")}
          >
            <div className="bp-export-mode-title">按日期范围</div>
            <div className="bp-export-mode-desc">选择起始日期 + 连续天数</div>
          </div>
        </div>

        {mode === "range" && (
          <div className="bp-export-range-opts">
            <label>
              起始日期
              <select value={startDate} onChange={(e) => setStartDate(e.target.value)}>
                {groupDates.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              连续天数
              <input
                type="number"
                min={1}
                max={365}
                value={days}
                onChange={(e) => setDays(Math.max(1, parseInt(e.target.value) || 1))}
              />
            </label>
          </div>
        )}

        <div className="bp-export-hint">
          导出位置：<code>workspace/exports/</code>
        </div>

        {error && (
          <div style={{ marginTop: 10, padding: "8px 12px", background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 6, color: "#b91c1c", fontSize: 12, fontFamily: "var(--font-mono)", wordBreak: "break-all" }}>
            导出失败：{error}
          </div>
        )}

        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button className="icon-btn" onClick={onClose} disabled={loading}>取消</button>
          <button className="icon-btn primary" onClick={handleExport} disabled={loading}>
            {loading ? "导出中…" : "导出 Excel"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 剧组黄历 — Almanac Modal
// ---------------------------------------------------------------------------

const LUNAR_YEARS = {
  2025: { leap: 6, months: [29,30,29,30,29,30,29,30,29,30,29,30,29], offset: new Date(2025,0,29) },
  2026: { leap: 0, months: [30,29,30,29,30,29,30,29,30,30,29,30],    offset: new Date(2026,0,17) },
  2027: { leap: 5, months: [30,29,30,29,30,29,30,29,30,29,30,29,30], offset: new Date(2027,0,6)  },
  2028: { leap: 0, months: [30,29,30,29,30,29,30,30,29,30,29,30],    offset: new Date(2028,0,26) },
};

// Module-level weather cache — survives modal close/reopen within the session
const ALMANAC_WEATHER_CACHE = {};
const LUNAR_MONTH_NAMES = ["正","二","三","四","五","六","七","八","九","十","冬","腊"];
const LUNAR_DAY_NAMES = ["初一","初二","初三","初四","初五","初六","初七","初八","初九","初十",
  "十一","十二","十三","十四","十五","十六","十七","十八","十九","二十",
  "廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"];

function toLunarDate(isoDate) {
  try {
    const [y, m, d] = isoDate.split("-").map(Number);
    const solar = new Date(y, m - 1, d);
    const yd = LUNAR_YEARS[y] || LUNAR_YEARS[2026];
    let diff = Math.round((solar - yd.offset) / 86400000);
    if (diff < 0) return "";
    let mi = 0;
    while (mi < yd.months.length && diff >= yd.months[mi]) { diff -= yd.months[mi++]; }
    const monthName = LUNAR_MONTH_NAMES[mi < 12 ? mi : mi - 1] || "?";
    return `${monthName}月${LUNAR_DAY_NAMES[diff] || ""}`;
  } catch { return ""; }
}

// SVG weather icons — line-art style, color-coded
const WEATHER_SVG = {
  sunny: (
    <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="4"/>
      <line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>
      <line x1="4.22" y1="4.22" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.78" y2="19.78"/>
      <line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>
      <line x1="4.22" y1="19.78" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.78" y2="4.22"/>
    </svg>
  ),
  partlyCloudy: (
    <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="3" stroke="#f59e0b" strokeWidth="1.8" fill="none"/>
      <line x1="10" y1="4" x2="10" y2="6" stroke="#f59e0b" strokeWidth="1.8"/>
      <line x1="4" y1="10" x2="6" y2="10" stroke="#f59e0b" strokeWidth="1.8"/>
      <line x1="5.05" y1="5.05" x2="6.46" y2="6.46" stroke="#f59e0b" strokeWidth="1.8"/>
      <path d="M14 14H7a4 4 0 0 1 0-8 4 4 0 0 1 7.5-1.5A3.5 3.5 0 1 1 14 14z" stroke="#94a3b8" strokeWidth="1.8" fill="rgba(148,163,184,0.15)"/>
    </svg>
  ),
  cloudy: (
    <svg viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" fill="rgba(148,163,184,0.15)"/>
    </svg>
  ),
  rain: (
    <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9" stroke="#64748b" strokeWidth="1.8" fill="rgba(148,163,184,0.15)"/>
      <line x1="8" y1="19" x2="8" y2="21" stroke="#3b82f6" strokeWidth="2"/>
      <line x1="12" y1="17" x2="12" y2="19" stroke="#3b82f6" strokeWidth="2"/>
      <line x1="16" y1="19" x2="16" y2="21" stroke="#3b82f6" strokeWidth="2"/>
    </svg>
  ),
  heavyRain: (
    <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9" stroke="#475569" strokeWidth="1.8" fill="rgba(100,116,139,0.15)"/>
      <line x1="7" y1="18" x2="7" y2="22" stroke="#2563eb" strokeWidth="2"/>
      <line x1="11" y1="16" x2="11" y2="20" stroke="#2563eb" strokeWidth="2"/>
      <line x1="15" y1="18" x2="15" y2="22" stroke="#2563eb" strokeWidth="2"/>
      <polyline points="9,22 11,20 13,22" stroke="#f59e0b" strokeWidth="1.5" fill="none"/>
    </svg>
  ),
  snow: (
    <svg viewBox="0 0 24 24" fill="none" stroke="#93c5fd" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25" fill="rgba(147,197,253,0.15)"/>
      <line x1="8" y1="16" x2="8" y2="20"/><line x1="8" y1="18" x2="6" y2="16"/><line x1="8" y1="18" x2="10" y2="16"/>
      <line x1="16" y1="16" x2="16" y2="20"/><line x1="16" y1="18" x2="14" y2="16"/><line x1="16" y1="18" x2="18" y2="16"/>
      <line x1="12" y1="18" x2="12" y2="22"/><line x1="12" y1="20" x2="10" y2="18"/><line x1="12" y1="20" x2="14" y2="18"/>
    </svg>
  ),
  fog: (
    <svg viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.8" strokeLinecap="round">
      <line x1="3" y1="8" x2="21" y2="8"/>
      <line x1="3" y1="12" x2="21" y2="12"/>
      <line x1="5" y1="16" x2="19" y2="16"/>
      <line x1="7" y1="20" x2="17" y2="20"/>
    </svg>
  ),
  thunder: (
    <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9" stroke="#64748b" strokeWidth="1.8" fill="rgba(148,163,184,0.15)"/>
      <polyline points="13,11 9,17 13,17 9,23" stroke="#f59e0b" strokeWidth="2" fill="none"/>
    </svg>
  ),
  wind: (
    <svg viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="1.8" strokeLinecap="round">
      <path d="M9.59 4.59A2 2 0 1 1 11 8H2"/>
      <path d="M12.59 19.41A2 2 0 1 0 14 16H2"/>
      <path d="M6.59 11.41A2 2 0 1 1 8 8H2"/>
    </svg>
  ),
  default: (
    <svg viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" stroke="#94a3b8" strokeWidth="1.8" fill="rgba(148,163,184,0.1)"/>
      <circle cx="17" cy="6" r="3" stroke="#f59e0b" strokeWidth="1.8" fill="rgba(251,191,36,0.15)"/>
    </svg>
  ),
};

function getWeatherIcon(desc, size) {
  if (!desc) return WEATHER_SVG.default;
  if (desc.includes("雷")) return WEATHER_SVG.thunder;
  if (desc.includes("暴雨") || desc.includes("大雨")) return WEATHER_SVG.heavyRain;
  if (desc.includes("雨")) return WEATHER_SVG.rain;
  if (desc.includes("雪")) return WEATHER_SVG.snow;
  if (desc.includes("雾") || desc.includes("霾")) return WEATHER_SVG.fog;
  if (desc.includes("大风") || desc.includes("台风")) return WEATHER_SVG.wind;
  if (desc.includes("晴")) return WEATHER_SVG.sunny;
  if (desc.includes("多云") || desc.includes("阵雨")) return WEATHER_SVG.partlyCloudy;
  if (desc.includes("阴") || desc.includes("云")) return WEATHER_SVG.cloudy;
  return WEATHER_SVG.default;
}

// Built-in yiji pool — deterministic per date, no API needed
const YIJI_POOL = {
  yi: [
    "宜 拍夜戏","宜 拍文戏","宜 拍动作戏","宜 拍外景","宜 拍内景",
    "宜 演员记词","宜 导演满意","宜 收工准时","宜 NG三次以内",
    "宜 道具不出错","宜 群演配合","宜 摄影机顺畅","宜 灯光到位",
    "宜 调色顺利","宜 制片省钱","宜 场记精准","宜 化妆快速",
    "宜 服装整齐","宜 音效清晰","宜 导演不发火","宜 演员不迟到",
    "宜 剧本不改","宜 天气配合","宜 设备不卡","宜 开机顺利",
  ],
  ji: [
    "忌 甩戏","忌 重拍","忌 超时","忌 设备故障","忌 演员迟到",
    "忌 导演发火","忌 剧本临时改","忌 制片催进度","忌 灯光打翻",
    "忌 道具丢失","忌 群演走位错","忌 摄影机卡带","忌 收音失败",
    "忌 化妆迟到","忌 服装穿错","忌 场记漏记","忌 下雨（外景日）",
    "忌 停电","忌 NG超十次","忌 演员忘词","忌 导演改剧本",
    "忌 制片超预算","忌 车辆堵路","忌 外景被驱逐",
  ],
};

function getBuiltinYiji(isoDate) {
  let h = 0;
  for (let i = 0; i < isoDate.length; i++) h = (h * 31 + isoDate.charCodeAt(i)) >>> 0;
  const pickN = (arr, seed, n) => {
    const out = []; const used = new Set(); let s = seed;
    while (out.length < n && out.length < arr.length) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const idx = s % arr.length;
      if (!used.has(idx)) { used.add(idx); out.push(arr[idx]); }
    }
    return out;
  };
  return { yi: pickN(YIJI_POOL.yi, h, 4), ji: pickN(YIJI_POOL.ji, h ^ 0xdeadbeef, 4), score: (h % 3) + 3 };
}

const FILM_QUOTES = [
  "光线是导演的语言，时间是剧组的货币。",
  "每一个NG都是通往完美的必经之路。",
  "好的场记，是剧组的记忆。",
  "外景天气不可控，内心节奏要稳住。",
  "演员的状态，是当天最重要的道具。",
  "收工准时，是对全组最好的尊重。",
  "一场戏的灵魂，藏在最后一个镜头里。",
  "制片管钱，导演管梦，统筹管一切。",
  "今天的辛苦，是明天剪辑室里的惊喜。",
  "群演的眼神，决定了背景的温度。",
  "摄影机开机的瞬间，时间开始有了重量。",
  "好剧本是地基，好执行是大厦。",
  "化妆师的手，是演员第二张脸。",
  "声音是画面的灵魂，别让收音师皱眉。",
  "每一个场景，都是一封写给观众的信。",
  "拍摄现场没有小事，只有没发现的大事。",
  "导演的一个眼神，值一千个字的剧本。",
  "今日不拖戏，明日不欠账。",
  "镜头里的每一秒，都是真实时间的礼物。",
  "剧组是一个小社会，统筹是它的市长。",
];

function getFilmQuote(isoDate) {
  let h = 0;
  for (let i = 0; i < isoDate.length; i++) h = (h * 31 + isoDate.charCodeAt(i)) >>> 0;
  return FILM_QUOTES[h % FILM_QUOTES.length];
}

// Sunrise / sunset / daylength SVG — soft pastel fills, thin strokes, designer-grade
const SUN_SVG = {
  sunrise: (
    <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="srGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a"/>
          <stop offset="100%" stopColor="#fb923c"/>
        </linearGradient>
        <linearGradient id="srHorizon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.3"/>
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <path d="M6 34 L42 34" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M4 34 Q24 10 44 34 Z" fill="url(#srHorizon)"/>
      <circle cx="24" cy="28" r="8" fill="url(#srGrad)"/>
      <path d="M24 14 L24 10 M14 22 L11 20 M34 22 L37 20 M10 28 L6 28 M38 28 L42 28" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M18 38 L30 38 M14 41 L34 41" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M20 30 L24 26 L28 30" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </svg>
  ),
  sunset: (
    <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ssGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fb923c"/>
          <stop offset="100%" stopColor="#dc2626"/>
        </linearGradient>
        <linearGradient id="ssHorizon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fca5a5" stopOpacity="0.35"/>
          <stop offset="100%" stopColor="#ea580c" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <path d="M6 34 L42 34" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M4 34 Q24 10 44 34 Z" fill="url(#ssHorizon)"/>
      <circle cx="24" cy="30" r="8" fill="url(#ssGrad)"/>
      <path d="M24 14 L24 10 M14 22 L11 20 M34 22 L37 20 M10 28 L6 28 M38 28 L42 28" stroke="#ea580c" strokeWidth="1.8" strokeLinecap="round" opacity="0.85"/>
      <path d="M18 38 L30 38 M14 41 L34 41" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M20 26 L24 30 L28 26" stroke="#b91c1c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </svg>
  ),
  daylength: (
    <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="dlGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fbbf24"/>
          <stop offset="50%" stopColor="#fde047"/>
          <stop offset="100%" stopColor="#fb923c"/>
        </linearGradient>
      </defs>
      <path d="M6 34 L42 34" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M8 34 Q24 8 40 34" stroke="url(#dlGrad)" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
      <circle cx="24" cy="12" r="5.5" fill="#fde047" stroke="#f59e0b" strokeWidth="1.3"/>
      <path d="M24 3 L24 5.5 M34 6 L32.5 8 M14 6 L15.5 8" stroke="#f59e0b" strokeWidth="1.6" strokeLinecap="round"/>
      <circle cx="8" cy="34" r="2" fill="#fb923c"/>
      <circle cx="40" cy="34" r="2" fill="#dc2626"/>
    </svg>
  ),
  cloudSmall: (
    <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cldNaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e2e8f0"/>
          <stop offset="100%" stopColor="#cbd5e1"/>
        </linearGradient>
      </defs>
      <path d="M36 28h-2.5A10 10 0 0 0 18 22a8 8 0 0 0-2 15.7h20a5 5 0 0 0 0-10z" fill="url(#cldNaGrad)" stroke="#94a3b8" strokeWidth="1.2"/>
    </svg>
  ),
};

function AlmanacModal({ schedule, master, profile, roleSchedule, onClose }) {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;

  const [viewMode, setViewMode] = useState("week"); // "week" | "month"
  const [curYear, setCurYear] = useState(today.getFullYear());
  const [curMonth, setCurMonth] = useState(today.getMonth());
  const [weekOffset, setWeekOffset] = useState(0); // weeks from current week
  const [selDate, setSelDate] = useState(todayStr);
  const [almanac, setAlmanac] = useState({});
  const [weatherCache, setWeatherCache] = useState(() => ALMANAC_WEATHER_CACHE);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [notePolishing, setNotePolishing] = useState(false);
  const [polishedNote, setPolishedNote] = useState("");

  const dateGroups = useMemo(() => {
    const m = {};
    (schedule.groups || []).forEach((g) => {
      if (g.date && !g.archived) { if (!m[g.date]) m[g.date] = []; m[g.date].push(g); }
    });
    return m;
  }, [schedule.groups]);

  const rowsById = useMemo(() => {
    const m = {};
    (master.rows || []).forEach((r) => { m[r.id] = r; });
    return m;
  }, [master.rows]);

  // 角色里程碑：按日期索引，每天涉及哪些角色有里程碑
  // 触发逻辑：找该角色在大计划中"最近一个今天或未来的排期日"挂预警
  // 若全部已过，则挂到最后一个排期日（让用户仍能看到历史提醒）
  const roleMilestonesByDate = useMemo(() => {
    const roleColumns = (profile?.columns || []).filter((c) => c.type === "role");
    if (!roleColumns.length || !roleSchedule) return {};
    const rows = (master.rows || []).filter((r) => !r.discarded);
    const sceneState = schedule?.sceneState || {};
    const groups = schedule?.groups || [];
    const result = {};

    roleColumns.forEach((col) => {
      const totalRows = rows.filter((r) => !!r.fields[col.id]);
      const totalScenes = totalRows.length;
      const totalPages = totalRows.reduce((s, r) => s + (r.fields?.pages || 0), 0);
      const shotRows = totalRows.filter((r) => (sceneState[r.id] || {}).status === "已拍");
      const shotScenes = shotRows.length;
      const shotPages = shotRows.reduce((s, r) => s + (r.fields?.pages || 0), 0);

      // 该角色所有有日期的排期组，按日期升序
      const plannedDays = groups.filter((g) =>
        g.date && !g.archived &&
        g.sceneIds.some((sid) => { const r = rows.find((x) => x.id === sid); return r && !!r.fields[col.id]; })
      ).sort((a, b) => (a.date > b.date ? 1 : -1));

      const totalPlannedDays = plannedDays.length;
      const shotDays = plannedDays.filter((g) =>
        g.sceneIds.some((sid) => { const r = rows.find((x) => x.id === sid); return r && !!r.fields[col.id] && (sceneState[sid] || {}).status === "已拍"; })
      ).length;

      const milestones = [];
      if (totalPlannedDays > 0 && shotDays > 0 && shotDays < totalPlannedDays && shotDays * 2 >= totalPlannedDays) {
        milestones.push({ type: "half-days", text: `天数过半 ${shotDays}/${totalPlannedDays}天` });
      }
      if (totalScenes > 0 && shotScenes > 0 && shotScenes < totalScenes && shotScenes * 2 >= totalScenes) {
        milestones.push({ type: "half-scenes", text: `场次过半 ${shotScenes}/${totalScenes}场` });
      }
      if (totalPages > 0 && shotPages > 0 && shotPages < totalPages && shotPages * 2 >= totalPages) {
        milestones.push({ type: "half-pages", text: `页数过半` });
      }
      if (totalPlannedDays > 0 && shotDays >= totalPlannedDays && totalScenes > 0 && shotScenes < totalScenes) {
        milestones.push({ type: "wrap", text: `即将杀青` });
      }
      if (!milestones.length) return;

      // 挂到"最近一个今天或未来的排期日"；若全部已过则挂最后一个排期日
      const futureOrToday = plannedDays.filter((g) => g.date >= todayStr);
      const targetGroup = futureOrToday.length > 0
        ? futureOrToday[0]
        : plannedDays[plannedDays.length - 1];
      if (!targetGroup) return;

      const ds = targetGroup.date;
      if (!result[ds]) result[ds] = [];
      result[ds].push({ role: col.label, milestones });
    });
    return result;
  }, [master, schedule, profile, roleSchedule, todayStr]);

  // Week navigation helpers
  const getWeekDates = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() - d.getDay() + offset * 7); // Sunday of target week
    return Array.from({length: 7}, (_, i) => {
      const dd = new Date(d); dd.setDate(d.getDate() + i);
      return `${dd.getFullYear()}-${String(dd.getMonth()+1).padStart(2,"0")}-${String(dd.getDate()).padStart(2,"0")}`;
    });
  };
  const weekDates = getWeekDates(weekOffset);
  const weekLabel = (() => {
    const s = weekDates[0]; const e = weekDates[6];
    return `${s.slice(5).replace("-","/")} – ${e.slice(5).replace("-","/")}`;
  })();

  useEffect(() => {
    fetch("/api/almanac").then(r => r.json()).then(setAlmanac).catch(() => {});
  }, []);

  const saveAlmanac = (next) => {
    setAlmanac(next);
    fetch("/api/almanac", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({almanac: next}) }).catch(() => {});
  };

  const fetchWeather = async (date) => {
    if (weatherCache[date] || ALMANAC_WEATHER_CACHE[date]) {
      if (!weatherCache[date]) setWeatherCache(prev => ({...prev, [date]: ALMANAC_WEATHER_CACHE[date]}));
      return;
    }
    const lodging = profile?.lodgings?.[0];
    const venue = (lodging?.address) || (lodging?.name) || "";
    if (!venue) return;
    setWeatherLoading(true);
    try {
      const r = await fetch("/api/weather", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({venue, date, mode:"auto"}) });
      const d = await r.json();
      if (d.ok) {
        ALMANAC_WEATHER_CACHE[date] = d;
        setWeatherCache(prev => ({...prev, [date]: d}));
      }
    } catch {} finally { setWeatherLoading(false); }
  };

  useEffect(() => { fetchWeather(selDate); }, [selDate]);

  // Auto-prefetch weather for visible dates that have outdoor scenes
  useEffect(() => {
    const dates = viewMode === "week" ? weekDates
      : Array.from({length: new Date(curYear, curMonth+1, 0).getDate()}, (_, i) =>
          `${curYear}-${String(curMonth+1).padStart(2,"0")}-${String(i+1).padStart(2,"0")}`);
    dates.forEach(ds => {
      if (!dateGroups[ds]) return;
      const grps = dateGroups[ds];
      const hasOutdoor = grps.some(g => (g.sceneIds||[]).some(sid => {
        const r = rowsById[sid]; return r && (r.fields?.io||"").startsWith("外");
      }));
      if (hasOutdoor) fetchWeather(ds);
    });
  }, [viewMode, weekOffset, curMonth, curYear]);

  // --- Warning engine ---
  // Returns { workload: null|"warn"|"crit", weather: null|"rain"|"wind", outdoorCount, sceneCount, pagesInt }
  const getDayWarnings = (ds) => {
    const grps = dateGroups[ds] || [];
    if (!grps.length) return null;
    const scenes = grps.flatMap(g => (g.sceneIds||[]).map(sid => rowsById[sid]).filter(Boolean));
    const sceneCount = scenes.length;
    const pagesInt = scenes.reduce((s, r) => s + (r.fields?.pages || 0), 0);
    const outdoorScenes = scenes.filter(r => (r.fields?.io||"").startsWith("外"));
    const outdoorCount = outdoorScenes.length;

    // Workload thresholds
    let workload = null;
    if (sceneCount >= 10 || pagesInt >= 1500) workload = "crit";
    else if (sceneCount >= 6 || pagesInt >= 800) workload = "warn";

    // Weather risk: outdoor scenes + bad weather
    let weather = null;
    const w = weatherCache[ds];
    if (w && outdoorCount > 0) {
      const desc = (w.dayweather || "") + (w.nightweather || "");
      const BAD_WEATHER = ["雨","雪","雷","冰雹","沙尘","大风","台风","暴"];
      if (BAD_WEATHER.some(k => desc.includes(k))) weather = "rain";
      else {
        const power = parseInt(w.daypower) || 0;
        if (power >= 5) weather = "wind";
      }
    }

    // Turnover: number of distinct locations that day
    const locSet = new Set(scenes.map(r => (r.fields?.location || "").trim()).filter(Boolean));
    const turnover = locSet.size >= 3 ? "high" : null;

    // Night scene alert: any scene with tod containing 夜 or io starting with 外夜/内夜
    const hasNight = scenes.some(r => {
      const tod = r.fields?.tod || ""; const io = r.fields?.io || "";
      return tod.includes("夜") || io.includes("夜");
    });
    const nightCount = scenes.filter(r => {
      const tod = r.fields?.tod || ""; const io = r.fields?.io || "";
      return tod.includes("夜") || io.includes("夜");
    }).length;

    // Actor density: count distinct roles with non-empty role_* cells
    const roleKeys = scenes.length ? Object.keys(scenes[0].fields || {}).filter(k => k.startsWith("role_")) : [];
    const activeRoles = new Set();
    scenes.forEach(r => {
      roleKeys.forEach(k => { if ((r.fields?.[k] || "").trim()) activeRoles.add(k); });
    });
    const actorCount = activeRoles.size;
    const actorDensity = actorCount >= 10 ? "high" : null;

    // Heavy scene: any single scene >= 500 (5页)
    const heavyScene = scenes.find(r => (r.fields?.pages || 0) >= 500);
    const heavyCount = scenes.filter(r => (r.fields?.pages || 0) >= 500).length;

    // Consecutive work days: count back from this ds looking for consecutive scheduled days
    let consecutive = 1;
    for (let i = 1; i < 14; i++) {
      const prev = new Date(ds); prev.setDate(prev.getDate() - i);
      const pds = `${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,"0")}-${String(prev.getDate()).padStart(2,"0")}`;
      if (dateGroups[pds] && (dateGroups[pds].length > 0)) consecutive++;
      else break;
    }
    const streak = consecutive >= 6 ? "long" : null;

    return {
      workload, weather, outdoorCount, sceneCount, pagesInt,
      turnover, locCount: locSet.size,
      nightShoot: hasNight ? "yes" : null, nightCount,
      actorDensity, actorCount,
      heavyScene: heavyScene ? "yes" : null, heavyCount, maxPages: heavyScene?.fields?.pages || 0,
      streak, consecutive,
    };
  };

  const polishNote = async () => {
    const note = (almanac[selDate]?.note || "").trim();
    if (!note) return;
    setNotePolishing(true); setPolishedNote("");
    try {
      const res = await fetch("/api/ai_polish", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({text: note, mode:"polish"}) });
      const d = await res.json();
      if (d.ok) setPolishedNote(d.result); else alert(d.error || "润色失败");
    } catch (e) { alert("请求失败: " + e); } finally { setNotePolishing(false); }
  };

  const updateNote = (val) => {
    saveAlmanac({...almanac, [selDate]: {...(almanac[selDate]||{}), note: val}});
    setPolishedNote("");
  };

  const firstDay = new Date(curYear, curMonth, 1).getDay();
  const daysInMonth = new Date(curYear, curMonth + 1, 0).getDate();
  const prevMonth = () => { if (curMonth===0){setCurYear(y=>y-1);setCurMonth(11);}else setCurMonth(m=>m-1); };
  const nextMonth = () => { if (curMonth===11){setCurYear(y=>y+1);setCurMonth(0);}else setCurMonth(m=>m+1); };

  const selAlmanac = almanac[selDate] || {};
  const selWeather = weatherCache[selDate];
  const selGroups = dateGroups[selDate] || [];
  const selScenes = selGroups.flatMap(g => (g.sceneIds||[]).map(sid => rowsById[sid]).filter(Boolean));
  const lunarSel = toLunarDate(selDate);
  const builtinYiji = getBuiltinYiji(selDate);
  const score = builtinYiji.score;

  // Trigger weather prefetch for all week dates on mount / week change
  useEffect(() => {
    weekDates.forEach(ds => fetchWeather(ds));
  }, [weekOffset]);

  // Parse ISO time "2026-05-12T05:26+08:00" → "05:26"
  const fmtTime = (iso) => {
    if (!iso) return "";
    const m = iso.match(/T(\d{2}:\d{2})/);
    return m ? m[1] : iso.slice(0, 5);
  };

  // Unified week strip: weather + scenes count + warning dots
  const RainBar = () => (
    <div className="alm-rainbar">
      {weekDates.map(ds => {
        const w = weatherCache[ds];
        const isSel = ds === selDate;
        const isToday = ds === todayStr;
        const dayNum = parseInt(ds.slice(8), 10);
        const DOW = ["日","一","二","三","四","五","六"][new Date(ds).getDay()];
        const warn = getDayWarnings(ds);
        const sceneCount = warn?.sceneCount || 0;
        const lunar = toLunarDate(ds);
        const lunarShort = lunar.replace(/月/,"").replace("初一","朔").replace("十五","望");
        return (
          <div key={ds} className={`alm-rainbar-cell${isSel?" is-selected":""}${isToday?" is-today":""}`} onClick={() => setSelDate(ds)}>
            <div className="alm-rainbar-dow">{DOW}</div>
            <div className="alm-rainbar-day">{dayNum}</div>
            <div className="alm-rainbar-lunar">{lunarShort}</div>
            {w ? (
              <>
                <div className="alm-rainbar-svg">{getWeatherIcon(w.dayweather)}</div>
                <div className="alm-rainbar-hi">{w.daytemp}°</div>
                <div className="alm-rainbar-lo">{w.nighttemp}°</div>
                {w.daywind && <div className="alm-rainbar-wind">{w.daypower}级</div>}
              </>
            ) : (
              <div className="alm-rainbar-na">{WEATHER_SVG.default}</div>
            )}
            {sceneCount > 0 && <div className="alm-rainbar-scenes">{sceneCount}场</div>}
            <div className="alm-rainbar-dots">
              {warn?.workload === "crit" && <span className="alm-rainbar-dot crit" title="超载" />}
              {warn?.workload === "warn" && <span className="alm-rainbar-dot warn" title="工作量重" />}
              {warn?.weather && <span className="alm-rainbar-dot weather" title={warn.weather==="rain"?"外景雨":"大风"} />}
              {warn?.turnover && <span className="alm-rainbar-dot turnover" title={`转场过多 ${warn.locCount}地`} />}
              {warn?.nightShoot && <span className="alm-rainbar-dot night" title={`夜戏 ${warn.nightCount}场`} />}
              {warn?.actorDensity && <span className="alm-rainbar-dot crowd" title={`演员密集 ${warn.actorCount}人`} />}
              {warn?.heavyScene && <span className="alm-rainbar-dot heavy" title={`大场重场 ${warn.heavyCount}场`} />}
              {warn?.streak && <span className="alm-rainbar-dot streak" title={`连续工作 ${warn.consecutive}天`} />}
            </div>
          </div>
        );
      })}
    </div>
  );

  // Week view: render 7 day columns
  const AlmWeekView = () => (
    <div className="alm-week-grid">
      {weekDates.map(ds => {
        const grps = dateGroups[ds] || [];
        const sceneCount = grps.reduce((n, g) => n + (g.sceneIds||[]).length, 0);
        const yiji = getBuiltinYiji(ds);
        const lunar = toLunarDate(ds);
        const lunarShort = lunar.replace(/月/,"").replace("初一","朔").replace("十五","望");
        const isToday = ds === todayStr;
        const isSel = ds === selDate;
        const dayNum = parseInt(ds.slice(8), 10);
        const DOW = ["日","一","二","三","四","五","六"][new Date(ds).getDay()];
        const warn = getDayWarnings(ds);
        return (
          <div key={ds} className={`alm-week-col${isToday?" is-today":""}${isSel?" is-selected":""}${warn?.workload==="crit"?" has-warn-crit":warn?.workload==="warn"?" has-warn":""}${warn?.weather?" has-warn-weather":""}`} onClick={() => setSelDate(ds)}>
            <div className="alm-week-dow">{DOW}</div>
            <div className="alm-week-daynum">{dayNum}</div>
            <div className="alm-week-lunar">{lunarShort}</div>
            {sceneCount > 0 && <div className="alm-week-scenes-dot">{sceneCount}场</div>}
            {warn?.weather && <div className="alm-warn-badge weather">{warn.weather==="rain"?"🌧 外景雨":"💨 大风"}</div>}
            {warn?.workload && <div className={`alm-warn-badge workload ${warn.workload}`}>{warn.workload==="crit"?"🔴 超载":"🟡 较重"}</div>}
            <div className="alm-week-yiji">
              {yiji.yi.slice(0,2).map((t,i) => <div key={i} className="alm-week-yi">{t.replace("宜 ","")}</div>)}
              {yiji.ji.slice(0,2).map((t,i) => <div key={i} className="alm-week-ji">{t.replace("忌 ","")}</div>)}
            </div>
          </div>
        );
      })}
    </div>
  );

  const AlmMonthView = () => (
    <>
      <div className="almanac-weekdays">
        {["日","一","二","三","四","五","六"].map(w => <div key={w} className="almanac-weekday">{w}</div>)}
      </div>
      <div className="almanac-grid">
        {Array.from({length: firstDay}).map((_,i) => <div key={"e"+i} className="almanac-day-cell empty" />)}
        {Array.from({length: daysInMonth}).map((_,i) => {
          const day = i + 1;
          const ds = `${curYear}-${String(curMonth+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
          const lunar = toLunarDate(ds);
          const lunarShort = lunar.replace(/月/,"").replace("初一","朔").replace("十五","望");
          const warn = getDayWarnings(ds);
          const warnClass = warn?.workload==="crit" ? " warn-crit" : warn?.workload==="warn" ? " warn-load" : "";
          const weatherClass = warn?.weather ? " warn-weather" : "";
          return (
            <div key={day} className={`almanac-day-cell${ds===todayStr?" is-today":""}${ds===selDate?" is-selected":""}${dateGroups[ds]?" has-scenes":""}${warnClass}${weatherClass}`} onClick={() => setSelDate(ds)}>
              <div className="almanac-day-num">{day}</div>
              <div className="almanac-day-lunar">{lunarShort}</div>
              <div className="almanac-day-indicators">
                {dateGroups[ds] && <div className="almanac-day-dot" />}
                {warn?.workload && <div className={`almanac-day-warn-dot workload ${warn.workload}`} title={warn.workload==="crit"?"超载":"工作量较重"} />}
                {warn?.weather && <div className="almanac-day-warn-dot weather" title={warn.weather==="rain"?"外景雨天风险":"大风预警"} />}
                {warn?.nightShoot && <div className="almanac-day-warn-dot night" title="夜戏" />}
                {warn?.turnover && <div className="almanac-day-warn-dot turnover" title="转场过多" />}
                {warn?.streak && <div className="almanac-day-warn-dot streak" title={`连续${warn.consecutive}天`} />}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal almanac-modal" onClick={e => e.stopPropagation()}>

        {/* Left panel: view toggle + calendar */}
        <div className="almanac-left">
          {/* View toggle */}
          <div className="alm-view-toggle">
            <button className={`alm-toggle-btn${viewMode==="week"?" active":""}`} onClick={() => setViewMode("week")}>周</button>
            <button className={`alm-toggle-btn${viewMode==="month"?" active":""}`} onClick={() => setViewMode("month")}>月</button>
          </div>

          {/* Navigation */}
          <div className="almanac-month-nav">
            {viewMode === "week" ? (
              <>
                <button className="icon-btn" onClick={() => setWeekOffset(o => o-1)}>‹</button>
                <span className="almanac-month-label">{weekLabel}</span>
                <button className="icon-btn" onClick={() => setWeekOffset(o => o+1)}>›</button>
              </>
            ) : (
              <>
                <button className="icon-btn" onClick={prevMonth}>‹</button>
                <span className="almanac-month-label">{curYear}年{curMonth+1}月</span>
                <button className="icon-btn" onClick={nextMonth}>›</button>
              </>
            )}
          </div>

          {viewMode === "week" ? (
            <RainBar />
          ) : <AlmMonthView />}

          {/* 天气条 — 放在日历下方，避免被右侧预警遮挡 */}
          {selWeather ? (
            <div className="alm-weather-strip">
              <div className="alm-ws-icon">{getWeatherIcon(selWeather.dayweather)}</div>
              <div className="alm-ws-info">
                <span className="alm-ws-date">{selDate.slice(5).replace("-","/")} 天气</span>
                <span className="alm-ws-temp">{selWeather.daytemp}° / {selWeather.nighttemp}°</span>
                <span className="alm-ws-desc">{selWeather.dayweather}{selWeather.nightweather && selWeather.nightweather !== selWeather.dayweather ? ` · 夜${selWeather.nightweather}` : ""}{selWeather.daywind ? `  ${selWeather.daywind}风${selWeather.daypower}级` : ""}</span>
              </div>
              <button className="icon-btn alm-weather-refresh" onClick={() => { delete ALMANAC_WEATHER_CACHE[selDate]; setWeatherCache(p=>{const n={...p};delete n[selDate];return n;}); setTimeout(()=>fetchWeather(selDate),50); }}>↺</button>
            </div>
          ) : (
            <div className="alm-weather-strip alm-weather-strip-na">
              <span className="alm-wi-na">暂无天气数据</span>
            </div>
          )}

          <div className="almanac-legend">
            <span className="almanac-legend-dot" /> 有排期
            <span className="almanac-legend-dot" style={{background:"#f59e0b",marginLeft:6}} /> 工作量重
            <span className="almanac-legend-dot" style={{background:"#ef4444",marginLeft:6}} /> 超载
            <span className="almanac-legend-dot" style={{background:"#38bdf8",marginLeft:6}} /> 外景风险
            <span className="almanac-legend-dot" style={{background:"#8b5cf6",marginLeft:6}} /> 夜戏
            <span className="almanac-legend-dot" style={{background:"#f97316",marginLeft:6}} /> 转场多
            <span className="almanac-legend-dot" style={{background:"#f87171",marginLeft:6}} /> 连续工作
          </div>
        </div>

        {/* Right: Day Detail */}
        <div className="almanac-right">
          <div className="almanac-right-header">
            <div className="almanac-right-title">
              <span className="almanac-right-date">{selDate}</span>
              {lunarSel && <span className="almanac-right-lunar">农历 {lunarSel}</span>}
            </div>
            <button className="icon-btn" onClick={onClose}>✕</button>
          </div>

          {/* Warning banners */}
          {(() => {
            const warn = getDayWarnings(selDate);
            const roleMilestones = roleMilestonesByDate[selDate] || [];
            const hasAny = (warn && (warn.workload || warn.weather || warn.turnover || warn.nightShoot || warn.actorDensity || warn.heavyScene || warn.streak)) || roleMilestones.length > 0;
            if (!hasAny) return null;
            return (
              <div className="alm-warn-panel">
                {warn && warn.workload === "crit" && (
                  <div className="alm-warn-row crit">
                    <span className="alm-warn-icon">🔴</span>
                    <div className="alm-warn-body">
                      <strong>超载预警</strong>
                      <span>当天 {warn.sceneCount} 场 · {pageDisp(warn.pagesInt)} 页，工作量极重，建议拆分或调整排期</span>
                    </div>
                  </div>
                )}
                {warn && warn.workload === "warn" && (
                  <div className="alm-warn-row warn">
                    <span className="alm-warn-icon">🟡</span>
                    <div className="alm-warn-body">
                      <strong>工作量较重</strong>
                      <span>当天 {warn.sceneCount} 场 · {pageDisp(warn.pagesInt)} 页，注意合理安排拍摄顺序</span>
                    </div>
                  </div>
                )}
                {warn && warn.weather === "rain" && (
                  <div className="alm-warn-row weather">
                    <span className="alm-warn-icon">🌧</span>
                    <div className="alm-warn-body">
                      <strong>外景雨天风险</strong>
                      <span>当天有 {warn.outdoorCount} 场外景，天气预报有雨/雪，建议准备备用内景方案</span>
                    </div>
                  </div>
                )}
                {warn && warn.weather === "wind" && (
                  <div className="alm-warn-row weather">
                    <span className="alm-warn-icon">💨</span>
                    <div className="alm-warn-body">
                      <strong>大风预警</strong>
                      <span>当天有 {warn.outdoorCount} 场外景，风力较大，注意收音和设备安全</span>
                    </div>
                  </div>
                )}
                {warn && warn.turnover && (
                  <div className="alm-warn-row turnover">
                    <span className="alm-warn-icon">🚐</span>
                    <div className="alm-warn-body">
                      <strong>转场过多</strong>
                      <span>当天涉及 {warn.locCount} 个不同拍摄地，车辆与物料调度需提前规划</span>
                    </div>
                  </div>
                )}
                {warn && warn.nightShoot && (
                  <div className="alm-warn-row night">
                    <span className="alm-warn-icon">🌙</span>
                    <div className="alm-warn-body">
                      <strong>夜戏预告</strong>
                      <span>当天有 {warn.nightCount} 场夜戏，注意灯光方案、收工时间与次日通告</span>
                    </div>
                  </div>
                )}
                {warn && warn.actorDensity && (
                  <div className="alm-warn-row crowd">
                    <span className="alm-warn-icon">👥</span>
                    <div className="alm-warn-body">
                      <strong>演员密集</strong>
                      <span>当天涉及 {warn.actorCount} 位演员，通告单与化妆/服装档期需仔细核对</span>
                    </div>
                  </div>
                )}
                {warn && warn.heavyScene && (
                  <div className="alm-warn-row heavy">
                    <span className="alm-warn-icon">🎬</span>
                    <div className="alm-warn-body">
                      <strong>大场 / 重场</strong>
                      <span>当天有 {warn.heavyCount} 场大场次（单场 ≥5页），需细致分镜与充足准备时间</span>
                    </div>
                  </div>
                )}
                {warn && warn.streak && (
                  <div className="alm-warn-row streak">
                    <span className="alm-warn-icon">🔥</span>
                    <div className="alm-warn-body">
                      <strong>连续工作 {warn.consecutive} 天</strong>
                      <span>剧组已连续排期 {warn.consecutive} 天无休，注意人员疲劳与安全风险</span>
                    </div>
                  </div>
                )}
                {roleMilestones.map((rm, ri) => {
                  const hasWrap = rm.milestones.some((m) => m.type === "wrap");
                  return (
                    <div key={ri} className={`alm-warn-row ${hasWrap ? "wrap" : "milestone"}`}>
                      <span className="alm-warn-icon">{hasWrap ? "🎬" : "🏁"}</span>
                      <div className="alm-warn-body">
                        <strong>{rm.role}</strong>
                        <div className="alm-tag-group">
                          {rm.milestones.map((m, mi) => (
                            <span key={mi} className={`alm-tag alm-tag-${m.type}`}>{m.text}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Almanac Card — 黄历 + 天气合并 */}
          <div className="almanac-card">
            <div className="alm-card-header">
              <div className="alm-card-header-left">
                <span className="alm-card-label">今日黄历</span>
                <span className="alm-card-lunar">{lunarSel}</span>
                <div className="alm-score-inline">
                  {[1,2,3,4,5].map(n => (
                    <span key={n} className={`alm-star${n <= score ? " lit" : ""}${score >= 4 && n <= score ? " gold" : ""}${score === 5 && n <= score ? " red" : ""}`}>★</span>
                  ))}
                  <span className="alm-score-text">{score >= 5 ? "大吉" : score >= 4 ? "吉" : score >= 3 ? "平" : "凶"}</span>
                </div>
              </div>
            </div>
            <div className="alm-yiji-row">
              <div className="alm-yiji-col yi">
                <div className="alm-yiji-head yi">宜</div>
                <div className="alm-tags">
                  {builtinYiji.yi.map((item, i) => (
                    <span key={i} className="alm-tag yi">{item.replace("宜 ","")}</span>
                  ))}
                </div>
              </div>
              <div className="alm-yiji-divider" />
              <div className="alm-yiji-col ji">
                <div className="alm-yiji-head ji">忌</div>
                <div className="alm-tags">
                  {builtinYiji.ji.map((item, i) => (
                    <span key={i} className="alm-tag ji">{item.replace("忌 ","")}</span>
                  ))}
                </div>
              </div>
            </div>
            {/* 日出日落紧凑行 */}
            {selWeather && (selWeather.sunrise || selWeather.sunset) && (
              <div className="alm-sun-strip">
                {selWeather.sunrise && <span className="alm-sun-chip">{SUN_SVG.sunrise} 日出 {fmtTime(selWeather.sunrise)}</span>}
                {selWeather.sunset  && <span className="alm-sun-chip">{SUN_SVG.sunset}  日落 {fmtTime(selWeather.sunset)}</span>}
                {selWeather.sunrise && selWeather.sunset && (() => {
                  const [sh,sm] = fmtTime(selWeather.sunrise).split(":").map(Number);
                  const [eh,em] = fmtTime(selWeather.sunset).split(":").map(Number);
                  const mins = (eh*60+em)-(sh*60+sm);
                  return mins > 0 ? <span className="alm-sun-chip">{SUN_SVG.daylength} 日照 {Math.floor(mins/60)}h{mins%60}m</span> : null;
                })()}
              </div>
            )}
            <div className="alm-quote">{getFilmQuote(selDate)}</div>
          </div>

          {/* Scenes */}
          {selScenes.length > 0 && (
            <div className="almanac-scenes">
              <div className="almanac-section-title" style={{marginBottom:8,color:"var(--ink-2)"}}>今日场次 · {selScenes.length}场</div>
              {selScenes.map((r, i) => {
                const ji = r.fields?.ji||""; const ch = r.fields?.chang||"";
                return (
                  <div key={i} className="almanac-scene-row">
                    <code className="almanac-scene-label">{ji?`${ji}-${ch}`:ch}</code>
                    <span className="almanac-scene-name">{(r.fields?.scene||"").slice(0,20)}</span>
                    {r.fields?.location && <span className="almanac-scene-loc">📍{(r.fields.location).slice(0,16)}</span>}
                  </div>
                );
              })}
            </div>
          )}

          {/* Notes */}
          <div className="almanac-notes">
            <div className="almanac-section-title" style={{marginBottom:8,color:"var(--ink-2)"}}>备注</div>
            <textarea className="almanac-notes-textarea" placeholder="记录今日拍摄备注…" value={selAlmanac.note||""} onChange={e => updateNote(e.target.value)} />
            <div className="almanac-notes-actions">
              <button className="icon-btn" onClick={polishNote} disabled={notePolishing||!(selAlmanac.note||"").trim()}>
                {notePolishing ? "润色中…" : "✦ DeepSeek 润色"}
              </button>
            </div>
            {polishedNote && (
              <div className="almanac-polished">
                <div className="almanac-polished-label">润色结果：</div>
                <div className="almanac-polished-text">{polishedNote}</div>
                <button className="icon-btn" style={{marginTop:6,fontSize:11}} onClick={() => updateNote(polishedNote)}>采用此版本</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function NoteModal({ value, onSave, onClose }) {
  const [text, setText] = useState(value || "");
  const [aiResult, setAiResult] = useState("");
  const [loading, setLoading] = useState(false);

  const doPolish = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setAiResult("");
    try {
      const resp = await fetch("/api/ai_polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim(), mode: "polish" }),
      });
      const data = await resp.json();
      if (data.ok) {
        setAiResult(data.result);
      } else {
        setAiResult("[错误] " + (data.error || "未知错误"));
      }
    } catch (e) {
      setAiResult("[错误] 网络请求失败");
    }
    setLoading(false);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal note-modal" onClick={(e) => e.stopPropagation()}>
        <h3>个人备注</h3>
        <textarea
          className="note-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="输入备注内容…"
          autoFocus
        />
        <div className="ai-actions">
          <button
            className={`icon-btn ai-btn ${loading ? "active" : ""}`}
            disabled={loading || !text.trim()}
            onClick={doPolish}
          >
            {loading ? "润色中…" : "DeepSeek 润色"}
          </button>
        </div>
        {aiResult && (
          <div className="ai-result">
            <div className="ai-result-text">{aiResult}</div>
            {!aiResult.startsWith("[错误]") && (
              <button className="icon-btn primary ai-adopt-btn" onClick={() => { setText(aiResult); setAiResult(""); }}>
                采用
              </button>
            )}
          </div>
        )}
        <div className="modal-actions">
          <button className="icon-btn" onClick={onClose}>取消</button>
          <button className="icon-btn primary" onClick={() => { onSave(text); onClose(); }}>保存</button>
        </div>
      </div>
    </div>
  );
}

function Toast({ message, action, onClose, variant }) {
  const duration = variant === "undo" ? 1800 : 8000;
  useEffect(() => {
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [onClose, duration]);
  if (variant === "undo") {
    return (
      <div className="toast toast-undo">
        <span className="toast-msg">{message}</span>
      </div>
    );
  }
  return (
    <div className="toast">
      <span className="toast-msg">{message}</span>
      {action && (
        <button className="toast-action" onClick={action.onClick}>{action.label}</button>
      )}
      <button className="toast-action" onClick={onClose}>关闭</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Master table view (顺场表 — fully editable)
// ---------------------------------------------------------------------------

