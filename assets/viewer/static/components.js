function CellInput({ value, onCommit, type = "text", className = "", placeholder = "", multiline = false }) {
  const normalized = value == null ? "" : String(value);
  const [v, setV] = useState(normalized);
  const [editing, setEditing] = useState(false);
  const prevRef = useRef(normalized);
  if (prevRef.current !== normalized) {
    prevRef.current = normalized;
    setV(normalized);
    if (editing) setEditing(false);
  }
  const commit = (val) => {
    const cur = val !== void 0 ? val : v;
    if (cur !== normalized) onCommit(cur);
    setEditing(false);
  };
  const cancel = () => {
    setV(normalized);
    setEditing(false);
  };
  if (type !== "text") {
    if (!editing) {
      return /* @__PURE__ */ React.createElement(
        "div",
        {
          className: `cell-input cell-display ${className}`,
          tabIndex: -1,
          onDoubleClick: (e) => {
            e.stopPropagation();
            setEditing(true);
          },
          title: "\u53CC\u51FB\u7F16\u8F91"
        },
        v || /* @__PURE__ */ React.createElement("span", { className: "cell-placeholder" }, placeholder)
      );
    }
    return /* @__PURE__ */ React.createElement(
      "input",
      {
        className: `cell-input ${className}`,
        type,
        value: v,
        placeholder,
        autoFocus: true,
        onChange: (e) => setV(e.target.value),
        onBlur: (e) => commit(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            cancel();
          }
          if (e.key === "Enter") {
            e.stopPropagation();
            e.target.blur();
          }
        },
        onContextMenu: (e) => e.preventDefault()
      }
    );
  }
  if (multiline) {
    const contentRows = Math.max(v.split("\n").length, Math.ceil(v.length / 22));
    const rows = Math.min(contentRows, 8);
    if (!editing) {
      return /* @__PURE__ */ React.createElement(
        "div",
        {
          className: `cell-input cell-textarea cell-textarea-closed cell-multiline-display ${className}`,
          tabIndex: -1,
          onDoubleClick: (e) => {
            e.stopPropagation();
            setEditing(true);
          },
          title: "\u53CC\u51FB\u7F16\u8F91"
        },
        v || /* @__PURE__ */ React.createElement("span", { className: "cell-placeholder" }, placeholder)
      );
    }
    return /* @__PURE__ */ React.createElement(
      "textarea",
      {
        className: `cell-input cell-textarea cell-textarea-open ${className}`,
        value: v,
        placeholder,
        rows,
        autoFocus: true,
        onChange: (e) => setV(e.target.value),
        onBlur: (e) => {
          commit(e.target.value);
        },
        onKeyDown: (e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            cancel();
          }
          if (e.key === "Enter" && (!e.shiftKey && !e.metaKey && !e.ctrlKey || e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.stopPropagation();
            commit();
          }
        },
        onContextMenu: (e) => e.preventDefault()
      }
    );
  }
  if (!editing) {
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        className: `cell-input cell-display ${className}`,
        tabIndex: -1,
        onDoubleClick: (e) => {
          e.stopPropagation();
          setEditing(true);
        },
        title: "\u53CC\u51FB\u7F16\u8F91"
      },
      v || /* @__PURE__ */ React.createElement("span", { className: "cell-placeholder" }, placeholder)
    );
  }
  return /* @__PURE__ */ React.createElement(
    "input",
    {
      className: `cell-input ${className}`,
      type: "text",
      value: v,
      placeholder,
      autoFocus: true,
      onChange: (e) => setV(e.target.value),
      onBlur: (e) => commit(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cancel();
        }
        if (e.key === "Enter") {
          e.stopPropagation();
          e.target.blur();
        }
      },
      onContextMenu: (e) => e.preventDefault()
    }
  );
}
function StatusPill({ value, onChange, defaultActualDate }) {
  const v = value || "\u672A\u62CD";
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
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "span",
    {
      ref,
      className: `status-pill ${statusClass(v)} ${open ? "open" : ""}`,
      onClick: (e) => {
        e.stopPropagation();
        setOpen((o) => !o);
      },
      title: `${v} \u2014 \u70B9\u51FB\u9009\u62E9`
    },
    /* @__PURE__ */ React.createElement("span", { className: "dot" }),
    v,
    /* @__PURE__ */ React.createElement("span", { className: "status-caret" }, "\u25BE")
  ), open && rect && /* @__PURE__ */ React.createElement("div", { className: "status-menu", style: { left: rect.left, top: rect.top } }, STATUS_OPTIONS.map((opt) => /* @__PURE__ */ React.createElement(Fragment, { key: opt.value }, opt.divider && /* @__PURE__ */ React.createElement("div", { className: "status-menu-divider" }), /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `status-menu-item ${opt.className} ${opt.value === v ? "active" : ""}`,
      onMouseDown: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        if (opt.value !== v) onChange(opt.value, defaultActualDate);
      }
    },
    /* @__PURE__ */ React.createElement("span", { className: "dot" }),
    /* @__PURE__ */ React.createElement("span", { className: "label-zh" }, opt.label),
    opt.en && /* @__PURE__ */ React.createElement("span", { className: "label-en" }, opt.en),
    opt.value === v && /* @__PURE__ */ React.createElement("span", { className: "status-menu-check" }, "\u2713")
  )))));
}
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
  return /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement(
    "span",
    {
      ref,
      className: `banner-tag ${currentTag ? "has-tag" : "no-tag"} ${open ? "open" : ""}`,
      onClick: (e) => {
        e.stopPropagation();
        setOpen((o) => !o);
      },
      onMouseDown: (e) => e.stopPropagation(),
      onDragStart: (e) => e.stopPropagation(),
      style: currentTag ? {
        color: currentTag.color,
        borderColor: currentTag.color,
        background: `${currentTag.color}14`
      } : null,
      title: currentTag ? `\u5206\u7EC4:${currentTag.name} \u2014 \u70B9\u51FB\u4FEE\u6539` : "\u70B9\u51FB\u9009\u62E9\u5206\u7EC4(A\u7EC4/B\u7EC4/\u5C0F\u5206\u961F)"
    },
    currentTag ? /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "banner-tag-dot", style: { background: currentTag.color } }), currentTag.name) : /* @__PURE__ */ React.createElement(Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "banner-tag-plus" }, "+"), " \u5206\u7EC4")
  ), open && rect && ReactDOM.createPortal(
    /* @__PURE__ */ React.createElement("div", { className: "tag-menu", style: { left: rect.left, top: rect.top } }, /* @__PURE__ */ React.createElement(
      "div",
      {
        className: `tag-menu-item tag-menu-none ${!currentTag ? "active" : ""}`,
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          if (currentTag) onSelect(null);
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-dot tag-menu-dot-none" }),
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-name" }, "\u65E0\u5206\u7EC4"),
      !currentTag && /* @__PURE__ */ React.createElement("span", { className: "tag-menu-check" }, "\u2713")
    ), tags.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "tag-menu-divider" }), tags.map((t) => /* @__PURE__ */ React.createElement(
      "div",
      {
        key: t.id,
        className: `tag-menu-item ${currentTag && currentTag.id === t.id ? "active" : ""}`,
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          if (!currentTag || currentTag.id !== t.id) onSelect(t.id);
        },
        style: currentTag && currentTag.id === t.id ? { background: `${t.color}14`, color: t.color } : null
      },
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-dot", style: { background: t.color } }),
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-name" }, t.name),
      currentTag && currentTag.id === t.id && /* @__PURE__ */ React.createElement("span", { className: "tag-menu-check" }, "\u2713")
    )), /* @__PURE__ */ React.createElement("div", { className: "tag-menu-divider" }), /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "tag-menu-item tag-menu-manage",
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          setMgrOpen(true);
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-dot tag-menu-dot-none" }, "\u2699"),
      /* @__PURE__ */ React.createElement("span", { className: "tag-menu-name" }, "\u7BA1\u7406\u5206\u7EC4\u2026")
    )),
    document.body
  ), mgrOpen && ReactDOM.createPortal(
    /* @__PURE__ */ React.createElement(
      TagManagerModal,
      {
        tags,
        dispatch,
        onClose: () => setMgrOpen(false)
      }
    ),
    document.body
  ));
}
function TagManagerModal({ tags, dispatch, onClose }) {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(TAG_COLOR_PALETTE[0]);
  const onAdd = () => {
    const name = newName.trim();
    if (!name) return;
    dispatch({ type: "TAG_ADD", name, color: newColor });
    setNewName("");
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose, onMouseDown: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "modal tag-manager-modal", onClick: (e) => e.stopPropagation(), onMouseDown: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u7BA1\u7406\u5206\u7EC4\u6807\u7B7E"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: 12, color: "var(--ink-3)" } }, '\u7528\u6765\u6807\u6CE8\u6BCF\u5929\u5C5E\u4E8E A \u7EC4\u3001B \u7EC4\u3001\u5C0F\u5206\u961F\u7B49\u3002\u53EF\u91CD\u547D\u540D\u3001\u6539\u8272\u3001\u5220\u9664;\u5220\u9664\u540E\u5DF2\u7528\u6B64\u6807\u7B7E\u7684\u5929\u4F1A\u53D8\u6210"\u65E0\u5206\u7EC4"\u3002'), /* @__PURE__ */ React.createElement("div", { className: "tag-mgr-list" }, tags.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "tag-mgr-empty" }, "\u8FD8\u6CA1\u6709\u6807\u7B7E \u2014 \u5728\u4E0B\u65B9\u6DFB\u52A0\u7B2C\u4E00\u4E2A") : tags.map((t) => /* @__PURE__ */ React.createElement(TagMgrRow, { key: t.id, tag: t, dispatch }))), /* @__PURE__ */ React.createElement("div", { className: "tag-mgr-add" }, /* @__PURE__ */ React.createElement("span", { className: "tag-mgr-add-label" }, "\u65B0\u589E:"), /* @__PURE__ */ React.createElement("span", { className: "tag-mgr-color-swatches" }, TAG_COLOR_PALETTE.map((c) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: c,
      className: `tag-mgr-swatch ${newColor === c ? "active" : ""}`,
      style: { background: c },
      onClick: () => setNewColor(c)
    }
  ))), /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "tag-mgr-input",
      type: "text",
      value: newName,
      placeholder: "\u6807\u7B7E\u540D,\u5982\u300C\u6B66\u620F\u7EC4\u300D",
      onChange: (e) => setNewName(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter") onAdd();
      },
      autoFocus: true
    }
  ), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", disabled: !newName.trim(), onClick: onAdd }, "\u6DFB\u52A0")), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u5173\u95ED"))));
}
function TagMgrRow({ tag, dispatch }) {
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState(tag.color);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setName(tag.name);
    setColor(tag.color);
  }, [tag.id, tag.name, tag.color]);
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
  return /* @__PURE__ */ React.createElement("div", { className: "tag-mgr-row" }, /* @__PURE__ */ React.createElement("span", { className: "tag-mgr-color-swatches inline" }, TAG_COLOR_PALETTE.map((c) => /* @__PURE__ */ React.createElement(
    "span",
    {
      key: c,
      className: `tag-mgr-swatch ${color === c ? "active" : ""}`,
      style: { background: c },
      onClick: () => {
        setColor(c);
        dispatch({ type: "TAG_UPDATE", tagId: tag.id, patch: { color: c } });
      }
    }
  ))), /* @__PURE__ */ React.createElement(
    "input",
    {
      className: "tag-mgr-input",
      type: "text",
      value: name,
      onChange: (e) => {
        setName(e.target.value);
        setEditing(true);
      },
      onBlur: commit,
      onKeyDown: (e) => {
        if (e.key === "Enter") e.target.blur();
      }
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "icon-btn tag-mgr-delete",
      onClick: () => {
        if (confirm(`\u5220\u9664\u6807\u7B7E\u300C${tag.name}\u300D?\u6240\u6709\u7528\u6B64\u6807\u7B7E\u7684\u5929\u4F1A\u53D8\u6210"\u65E0\u5206\u7EC4"\u3002`)) {
          dispatch({ type: "TAG_DELETE", tagId: tag.id });
        }
      },
      title: "\u5220\u9664\u6807\u7B7E"
    },
    "\xD7"
  ));
}
function ConfirmModal({ title, message, options, onClose }) {
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, title), /* @__PURE__ */ React.createElement("p", null, message), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, options.map((opt, i) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: i,
      className: `icon-btn ${opt.primary ? "primary" : ""} ${opt.danger ? "danger" : ""}`,
      onClick: () => {
        opt.onSelect && opt.onSelect();
        onClose();
      }
    },
    opt.label
  )))));
}
function BigPlanExportModal({ schedule, onExport, onClose }) {
  const [mode, setMode] = useState("all");
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const groupDates = useMemo(() => {
    const dates = (schedule.groups || []).map((g) => g.date).filter(Boolean).sort();
    return [...new Set(dates)];
  }, [schedule.groups]);
  const [startDate, setStartDate] = useState(() => groupDates[0] || "");
  const handleExport = async () => {
    setLoading(true);
    setError(null);
    try {
      await onExport({ mode, startDate: mode === "range" ? startDate : void 0, days: mode === "range" ? days : void 0 });
      onClose();
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal bp-export-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", { style: { marginBottom: 16 } }, "\u5BFC\u51FA\u5927\u8BA1\u5212"), /* @__PURE__ */ React.createElement("div", { className: "bp-export-mode-cards" }, /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `bp-export-mode-card ${mode === "all" ? "selected" : ""}`,
      onClick: () => setMode("all")
    },
    /* @__PURE__ */ React.createElement("div", { className: "bp-export-mode-title" }, "\u5168\u90E8\u5BFC\u51FA"),
    /* @__PURE__ */ React.createElement("div", { className: "bp-export-mode-desc" }, "\u6240\u6709\u5DF2\u6392\u671F\u5929\u7EC4 + \u672A\u6392\u671F\u5206\u533A")
  ), /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `bp-export-mode-card ${mode === "range" ? "selected" : ""}`,
      onClick: () => setMode("range")
    },
    /* @__PURE__ */ React.createElement("div", { className: "bp-export-mode-title" }, "\u6309\u65E5\u671F\u8303\u56F4"),
    /* @__PURE__ */ React.createElement("div", { className: "bp-export-mode-desc" }, "\u9009\u62E9\u8D77\u59CB\u65E5\u671F + \u8FDE\u7EED\u5929\u6570")
  )), mode === "range" && /* @__PURE__ */ React.createElement("div", { className: "bp-export-range-opts" }, /* @__PURE__ */ React.createElement("label", null, "\u8D77\u59CB\u65E5\u671F", /* @__PURE__ */ React.createElement("select", { value: startDate, onChange: (e) => setStartDate(e.target.value) }, groupDates.map((d) => /* @__PURE__ */ React.createElement("option", { key: d, value: d }, d)))), /* @__PURE__ */ React.createElement("label", null, "\u8FDE\u7EED\u5929\u6570", /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      min: 1,
      max: 365,
      value: days,
      onChange: (e) => setDays(Math.max(1, parseInt(e.target.value) || 1))
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "bp-export-hint" }, "\u5BFC\u51FA\u4F4D\u7F6E\uFF1A", /* @__PURE__ */ React.createElement("code", null, "workspace/exports/")), error && /* @__PURE__ */ React.createElement("div", { style: { marginTop: 10, padding: "8px 12px", background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 6, color: "#b91c1c", fontSize: 12, fontFamily: "var(--font-mono)", wordBreak: "break-all" } }, "\u5BFC\u51FA\u5931\u8D25\uFF1A", error), /* @__PURE__ */ React.createElement("div", { className: "modal-actions", style: { marginTop: 16 } }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose, disabled: loading }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: handleExport, disabled: loading }, loading ? "\u5BFC\u51FA\u4E2D\u2026" : "\u5BFC\u51FA Excel"))));
}
const LUNAR_YEARS = {
  2025: { leap: 6, months: [29, 30, 29, 30, 29, 30, 29, 30, 29, 30, 29, 30, 29], offset: new Date(2025, 0, 29) },
  2026: { leap: 0, months: [30, 29, 30, 29, 30, 29, 30, 29, 30, 30, 29, 30], offset: new Date(2026, 0, 17) },
  2027: { leap: 5, months: [30, 29, 30, 29, 30, 29, 30, 29, 30, 29, 30, 29, 30], offset: new Date(2027, 0, 6) },
  2028: { leap: 0, months: [30, 29, 30, 29, 30, 29, 30, 30, 29, 30, 29, 30], offset: new Date(2028, 0, 26) }
};
const ALMANAC_WEATHER_CACHE = {};
const LUNAR_MONTH_NAMES = ["\u6B63", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u4E03", "\u516B", "\u4E5D", "\u5341", "\u51AC", "\u814A"];
const LUNAR_DAY_NAMES = [
  "\u521D\u4E00",
  "\u521D\u4E8C",
  "\u521D\u4E09",
  "\u521D\u56DB",
  "\u521D\u4E94",
  "\u521D\u516D",
  "\u521D\u4E03",
  "\u521D\u516B",
  "\u521D\u4E5D",
  "\u521D\u5341",
  "\u5341\u4E00",
  "\u5341\u4E8C",
  "\u5341\u4E09",
  "\u5341\u56DB",
  "\u5341\u4E94",
  "\u5341\u516D",
  "\u5341\u4E03",
  "\u5341\u516B",
  "\u5341\u4E5D",
  "\u4E8C\u5341",
  "\u5EFF\u4E00",
  "\u5EFF\u4E8C",
  "\u5EFF\u4E09",
  "\u5EFF\u56DB",
  "\u5EFF\u4E94",
  "\u5EFF\u516D",
  "\u5EFF\u4E03",
  "\u5EFF\u516B",
  "\u5EFF\u4E5D",
  "\u4E09\u5341"
];
function toLunarDate(isoDate) {
  try {
    const [y, m, d] = isoDate.split("-").map(Number);
    const solar = new Date(y, m - 1, d);
    const yd = LUNAR_YEARS[y] || LUNAR_YEARS[2026];
    let diff = Math.round((solar - yd.offset) / 864e5);
    if (diff < 0) return "";
    let mi = 0;
    while (mi < yd.months.length && diff >= yd.months[mi]) {
      diff -= yd.months[mi++];
    }
    const monthName = LUNAR_MONTH_NAMES[mi < 12 ? mi : mi - 1] || "?";
    return `${monthName}\u6708${LUNAR_DAY_NAMES[diff] || ""}`;
  } catch {
    return "";
  }
}
const WEATHER_SVG = {
  sunny: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "#f59e0b", strokeWidth: "1.8", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "4" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "2", x2: "12", y2: "5" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "19", x2: "12", y2: "22" }), /* @__PURE__ */ React.createElement("line", { x1: "4.22", y1: "4.22", x2: "6.34", y2: "6.34" }), /* @__PURE__ */ React.createElement("line", { x1: "17.66", y1: "17.66", x2: "19.78", y2: "19.78" }), /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "12", x2: "5", y2: "12" }), /* @__PURE__ */ React.createElement("line", { x1: "19", y1: "12", x2: "22", y2: "12" }), /* @__PURE__ */ React.createElement("line", { x1: "4.22", y1: "19.78", x2: "6.34", y2: "17.66" }), /* @__PURE__ */ React.createElement("line", { x1: "17.66", y1: "6.34", x2: "19.78", y2: "4.22" })),
  partlyCloudy: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("circle", { cx: "10", cy: "10", r: "3", stroke: "#f59e0b", strokeWidth: "1.8", fill: "none" }), /* @__PURE__ */ React.createElement("line", { x1: "10", y1: "4", x2: "10", y2: "6", stroke: "#f59e0b", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("line", { x1: "4", y1: "10", x2: "6", y2: "10", stroke: "#f59e0b", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("line", { x1: "5.05", y1: "5.05", x2: "6.46", y2: "6.46", stroke: "#f59e0b", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("path", { d: "M14 14H7a4 4 0 0 1 0-8 4 4 0 0 1 7.5-1.5A3.5 3.5 0 1 1 14 14z", stroke: "#94a3b8", strokeWidth: "1.8", fill: "rgba(148,163,184,0.15)" })),
  cloudy: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "#94a3b8", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z", fill: "rgba(148,163,184,0.15)" })),
  rain: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9", stroke: "#64748b", strokeWidth: "1.8", fill: "rgba(148,163,184,0.15)" }), /* @__PURE__ */ React.createElement("line", { x1: "8", y1: "19", x2: "8", y2: "21", stroke: "#3b82f6", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "17", x2: "12", y2: "19", stroke: "#3b82f6", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("line", { x1: "16", y1: "19", x2: "16", y2: "21", stroke: "#3b82f6", strokeWidth: "2" })),
  heavyRain: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9", stroke: "#475569", strokeWidth: "1.8", fill: "rgba(100,116,139,0.15)" }), /* @__PURE__ */ React.createElement("line", { x1: "7", y1: "18", x2: "7", y2: "22", stroke: "#2563eb", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("line", { x1: "11", y1: "16", x2: "11", y2: "20", stroke: "#2563eb", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("line", { x1: "15", y1: "18", x2: "15", y2: "22", stroke: "#2563eb", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("polyline", { points: "9,22 11,20 13,22", stroke: "#f59e0b", strokeWidth: "1.5", fill: "none" })),
  snow: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "#93c5fd", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25", fill: "rgba(147,197,253,0.15)" }), /* @__PURE__ */ React.createElement("line", { x1: "8", y1: "16", x2: "8", y2: "20" }), /* @__PURE__ */ React.createElement("line", { x1: "8", y1: "18", x2: "6", y2: "16" }), /* @__PURE__ */ React.createElement("line", { x1: "8", y1: "18", x2: "10", y2: "16" }), /* @__PURE__ */ React.createElement("line", { x1: "16", y1: "16", x2: "16", y2: "20" }), /* @__PURE__ */ React.createElement("line", { x1: "16", y1: "18", x2: "14", y2: "16" }), /* @__PURE__ */ React.createElement("line", { x1: "16", y1: "18", x2: "18", y2: "16" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "18", x2: "12", y2: "22" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "20", x2: "10", y2: "18" }), /* @__PURE__ */ React.createElement("line", { x1: "12", y1: "20", x2: "14", y2: "18" })),
  fog: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "#94a3b8", strokeWidth: "1.8", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("line", { x1: "3", y1: "8", x2: "21", y2: "8" }), /* @__PURE__ */ React.createElement("line", { x1: "3", y1: "12", x2: "21", y2: "12" }), /* @__PURE__ */ React.createElement("line", { x1: "5", y1: "16", x2: "19", y2: "16" }), /* @__PURE__ */ React.createElement("line", { x1: "7", y1: "20", x2: "17", y2: "20" })),
  thunder: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9", stroke: "#64748b", strokeWidth: "1.8", fill: "rgba(148,163,184,0.15)" }), /* @__PURE__ */ React.createElement("polyline", { points: "13,11 9,17 13,17 9,23", stroke: "#f59e0b", strokeWidth: "2", fill: "none" })),
  wind: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "#64748b", strokeWidth: "1.8", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M9.59 4.59A2 2 0 1 1 11 8H2" }), /* @__PURE__ */ React.createElement("path", { d: "M12.59 19.41A2 2 0 1 0 14 16H2" }), /* @__PURE__ */ React.createElement("path", { d: "M6.59 11.41A2 2 0 1 1 8 8H2" })),
  default: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z", stroke: "#94a3b8", strokeWidth: "1.8", fill: "rgba(148,163,184,0.1)" }), /* @__PURE__ */ React.createElement("circle", { cx: "17", cy: "6", r: "3", stroke: "#f59e0b", strokeWidth: "1.8", fill: "rgba(251,191,36,0.15)" }))
};
function getWeatherIcon(desc, size) {
  if (!desc) return WEATHER_SVG.default;
  if (desc.includes("\u96F7")) return WEATHER_SVG.thunder;
  if (desc.includes("\u66B4\u96E8") || desc.includes("\u5927\u96E8")) return WEATHER_SVG.heavyRain;
  if (desc.includes("\u96E8")) return WEATHER_SVG.rain;
  if (desc.includes("\u96EA")) return WEATHER_SVG.snow;
  if (desc.includes("\u96FE") || desc.includes("\u973E")) return WEATHER_SVG.fog;
  if (desc.includes("\u5927\u98CE") || desc.includes("\u53F0\u98CE")) return WEATHER_SVG.wind;
  if (desc.includes("\u6674")) return WEATHER_SVG.sunny;
  if (desc.includes("\u591A\u4E91") || desc.includes("\u9635\u96E8")) return WEATHER_SVG.partlyCloudy;
  if (desc.includes("\u9634") || desc.includes("\u4E91")) return WEATHER_SVG.cloudy;
  return WEATHER_SVG.default;
}
const YIJI_POOL = {
  yi: [
    "\u5B9C \u62CD\u591C\u620F",
    "\u5B9C \u62CD\u6587\u620F",
    "\u5B9C \u62CD\u52A8\u4F5C\u620F",
    "\u5B9C \u62CD\u5916\u666F",
    "\u5B9C \u62CD\u5185\u666F",
    "\u5B9C \u6F14\u5458\u8BB0\u8BCD",
    "\u5B9C \u5BFC\u6F14\u6EE1\u610F",
    "\u5B9C \u6536\u5DE5\u51C6\u65F6",
    "\u5B9C NG\u4E09\u6B21\u4EE5\u5185",
    "\u5B9C \u9053\u5177\u4E0D\u51FA\u9519",
    "\u5B9C \u7FA4\u6F14\u914D\u5408",
    "\u5B9C \u6444\u5F71\u673A\u987A\u7545",
    "\u5B9C \u706F\u5149\u5230\u4F4D",
    "\u5B9C \u8C03\u8272\u987A\u5229",
    "\u5B9C \u5236\u7247\u7701\u94B1",
    "\u5B9C \u573A\u8BB0\u7CBE\u51C6",
    "\u5B9C \u5316\u5986\u5FEB\u901F",
    "\u5B9C \u670D\u88C5\u6574\u9F50",
    "\u5B9C \u97F3\u6548\u6E05\u6670",
    "\u5B9C \u5BFC\u6F14\u4E0D\u53D1\u706B",
    "\u5B9C \u6F14\u5458\u4E0D\u8FDF\u5230",
    "\u5B9C \u5267\u672C\u4E0D\u6539",
    "\u5B9C \u5929\u6C14\u914D\u5408",
    "\u5B9C \u8BBE\u5907\u4E0D\u5361",
    "\u5B9C \u5F00\u673A\u987A\u5229"
  ],
  ji: [
    "\u5FCC \u7529\u620F",
    "\u5FCC \u91CD\u62CD",
    "\u5FCC \u8D85\u65F6",
    "\u5FCC \u8BBE\u5907\u6545\u969C",
    "\u5FCC \u6F14\u5458\u8FDF\u5230",
    "\u5FCC \u5BFC\u6F14\u53D1\u706B",
    "\u5FCC \u5267\u672C\u4E34\u65F6\u6539",
    "\u5FCC \u5236\u7247\u50AC\u8FDB\u5EA6",
    "\u5FCC \u706F\u5149\u6253\u7FFB",
    "\u5FCC \u9053\u5177\u4E22\u5931",
    "\u5FCC \u7FA4\u6F14\u8D70\u4F4D\u9519",
    "\u5FCC \u6444\u5F71\u673A\u5361\u5E26",
    "\u5FCC \u6536\u97F3\u5931\u8D25",
    "\u5FCC \u5316\u5986\u8FDF\u5230",
    "\u5FCC \u670D\u88C5\u7A7F\u9519",
    "\u5FCC \u573A\u8BB0\u6F0F\u8BB0",
    "\u5FCC \u4E0B\u96E8\uFF08\u5916\u666F\u65E5\uFF09",
    "\u5FCC \u505C\u7535",
    "\u5FCC NG\u8D85\u5341\u6B21",
    "\u5FCC \u6F14\u5458\u5FD8\u8BCD",
    "\u5FCC \u5BFC\u6F14\u6539\u5267\u672C",
    "\u5FCC \u5236\u7247\u8D85\u9884\u7B97",
    "\u5FCC \u8F66\u8F86\u5835\u8DEF",
    "\u5FCC \u5916\u666F\u88AB\u9A71\u9010"
  ]
};
function getBuiltinYiji(isoDate) {
  let h = 0;
  for (let i = 0; i < isoDate.length; i++) h = h * 31 + isoDate.charCodeAt(i) >>> 0;
  const pickN = (arr, seed, n) => {
    const out = [];
    const used = /* @__PURE__ */ new Set();
    let s = seed;
    while (out.length < n && out.length < arr.length) {
      s = s * 1664525 + 1013904223 >>> 0;
      const idx = s % arr.length;
      if (!used.has(idx)) {
        used.add(idx);
        out.push(arr[idx]);
      }
    }
    return out;
  };
  return { yi: pickN(YIJI_POOL.yi, h, 4), ji: pickN(YIJI_POOL.ji, h ^ 3735928559, 4), score: h % 3 + 3 };
}
const FILM_QUOTES = [
  "\u5149\u7EBF\u662F\u5BFC\u6F14\u7684\u8BED\u8A00\uFF0C\u65F6\u95F4\u662F\u5267\u7EC4\u7684\u8D27\u5E01\u3002",
  "\u6BCF\u4E00\u4E2ANG\u90FD\u662F\u901A\u5F80\u5B8C\u7F8E\u7684\u5FC5\u7ECF\u4E4B\u8DEF\u3002",
  "\u597D\u7684\u573A\u8BB0\uFF0C\u662F\u5267\u7EC4\u7684\u8BB0\u5FC6\u3002",
  "\u5916\u666F\u5929\u6C14\u4E0D\u53EF\u63A7\uFF0C\u5185\u5FC3\u8282\u594F\u8981\u7A33\u4F4F\u3002",
  "\u6F14\u5458\u7684\u72B6\u6001\uFF0C\u662F\u5F53\u5929\u6700\u91CD\u8981\u7684\u9053\u5177\u3002",
  "\u6536\u5DE5\u51C6\u65F6\uFF0C\u662F\u5BF9\u5168\u7EC4\u6700\u597D\u7684\u5C0A\u91CD\u3002",
  "\u4E00\u573A\u620F\u7684\u7075\u9B42\uFF0C\u85CF\u5728\u6700\u540E\u4E00\u4E2A\u955C\u5934\u91CC\u3002",
  "\u5236\u7247\u7BA1\u94B1\uFF0C\u5BFC\u6F14\u7BA1\u68A6\uFF0C\u7EDF\u7B79\u7BA1\u4E00\u5207\u3002",
  "\u4ECA\u5929\u7684\u8F9B\u82E6\uFF0C\u662F\u660E\u5929\u526A\u8F91\u5BA4\u91CC\u7684\u60CA\u559C\u3002",
  "\u7FA4\u6F14\u7684\u773C\u795E\uFF0C\u51B3\u5B9A\u4E86\u80CC\u666F\u7684\u6E29\u5EA6\u3002",
  "\u6444\u5F71\u673A\u5F00\u673A\u7684\u77AC\u95F4\uFF0C\u65F6\u95F4\u5F00\u59CB\u6709\u4E86\u91CD\u91CF\u3002",
  "\u597D\u5267\u672C\u662F\u5730\u57FA\uFF0C\u597D\u6267\u884C\u662F\u5927\u53A6\u3002",
  "\u5316\u5986\u5E08\u7684\u624B\uFF0C\u662F\u6F14\u5458\u7B2C\u4E8C\u5F20\u8138\u3002",
  "\u58F0\u97F3\u662F\u753B\u9762\u7684\u7075\u9B42\uFF0C\u522B\u8BA9\u6536\u97F3\u5E08\u76B1\u7709\u3002",
  "\u6BCF\u4E00\u4E2A\u573A\u666F\uFF0C\u90FD\u662F\u4E00\u5C01\u5199\u7ED9\u89C2\u4F17\u7684\u4FE1\u3002",
  "\u62CD\u6444\u73B0\u573A\u6CA1\u6709\u5C0F\u4E8B\uFF0C\u53EA\u6709\u6CA1\u53D1\u73B0\u7684\u5927\u4E8B\u3002",
  "\u5BFC\u6F14\u7684\u4E00\u4E2A\u773C\u795E\uFF0C\u503C\u4E00\u5343\u4E2A\u5B57\u7684\u5267\u672C\u3002",
  "\u4ECA\u65E5\u4E0D\u62D6\u620F\uFF0C\u660E\u65E5\u4E0D\u6B20\u8D26\u3002",
  "\u955C\u5934\u91CC\u7684\u6BCF\u4E00\u79D2\uFF0C\u90FD\u662F\u771F\u5B9E\u65F6\u95F4\u7684\u793C\u7269\u3002",
  "\u5267\u7EC4\u662F\u4E00\u4E2A\u5C0F\u793E\u4F1A\uFF0C\u7EDF\u7B79\u662F\u5B83\u7684\u5E02\u957F\u3002"
];
function getFilmQuote(isoDate) {
  let h = 0;
  for (let i = 0; i < isoDate.length; i++) h = h * 31 + isoDate.charCodeAt(i) >>> 0;
  return FILM_QUOTES[h % FILM_QUOTES.length];
}
const SUN_SVG = {
  sunrise: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 48 48", fill: "none", xmlns: "http://www.w3.org/2000/svg" }, /* @__PURE__ */ React.createElement("defs", null, /* @__PURE__ */ React.createElement("linearGradient", { id: "srGrad", x1: "0", y1: "0", x2: "0", y2: "1" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#fde68a" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#fb923c" })), /* @__PURE__ */ React.createElement("linearGradient", { id: "srHorizon", x1: "0", y1: "0", x2: "0", y2: "1" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#fef3c7", stopOpacity: "0.3" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#fbbf24", stopOpacity: "0" }))), /* @__PURE__ */ React.createElement("path", { d: "M6 34 L42 34", stroke: "#cbd5e1", strokeWidth: "1.5", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M4 34 Q24 10 44 34 Z", fill: "url(#srHorizon)" }), /* @__PURE__ */ React.createElement("circle", { cx: "24", cy: "28", r: "8", fill: "url(#srGrad)" }), /* @__PURE__ */ React.createElement("path", { d: "M24 14 L24 10 M14 22 L11 20 M34 22 L37 20 M10 28 L6 28 M38 28 L42 28", stroke: "#f59e0b", strokeWidth: "1.8", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M18 38 L30 38 M14 41 L34 41", stroke: "#94a3b8", strokeWidth: "1.5", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M20 30 L24 26 L28 30", stroke: "#ea580c", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", fill: "none" })),
  sunset: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 48 48", fill: "none", xmlns: "http://www.w3.org/2000/svg" }, /* @__PURE__ */ React.createElement("defs", null, /* @__PURE__ */ React.createElement("linearGradient", { id: "ssGrad", x1: "0", y1: "0", x2: "0", y2: "1" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#fb923c" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#dc2626" })), /* @__PURE__ */ React.createElement("linearGradient", { id: "ssHorizon", x1: "0", y1: "0", x2: "0", y2: "1" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#fca5a5", stopOpacity: "0.35" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#ea580c", stopOpacity: "0" }))), /* @__PURE__ */ React.createElement("path", { d: "M6 34 L42 34", stroke: "#cbd5e1", strokeWidth: "1.5", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M4 34 Q24 10 44 34 Z", fill: "url(#ssHorizon)" }), /* @__PURE__ */ React.createElement("circle", { cx: "24", cy: "30", r: "8", fill: "url(#ssGrad)" }), /* @__PURE__ */ React.createElement("path", { d: "M24 14 L24 10 M14 22 L11 20 M34 22 L37 20 M10 28 L6 28 M38 28 L42 28", stroke: "#ea580c", strokeWidth: "1.8", strokeLinecap: "round", opacity: "0.85" }), /* @__PURE__ */ React.createElement("path", { d: "M18 38 L30 38 M14 41 L34 41", stroke: "#94a3b8", strokeWidth: "1.5", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M20 26 L24 30 L28 26", stroke: "#b91c1c", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", fill: "none" })),
  daylength: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 48 48", fill: "none", xmlns: "http://www.w3.org/2000/svg" }, /* @__PURE__ */ React.createElement("defs", null, /* @__PURE__ */ React.createElement("linearGradient", { id: "dlGrad", x1: "0", y1: "0", x2: "1", y2: "0" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#fbbf24" }), /* @__PURE__ */ React.createElement("stop", { offset: "50%", stopColor: "#fde047" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#fb923c" }))), /* @__PURE__ */ React.createElement("path", { d: "M6 34 L42 34", stroke: "#cbd5e1", strokeWidth: "1.5", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M8 34 Q24 8 40 34", stroke: "url(#dlGrad)", strokeWidth: "2.4", strokeLinecap: "round", fill: "none" }), /* @__PURE__ */ React.createElement("circle", { cx: "24", cy: "12", r: "5.5", fill: "#fde047", stroke: "#f59e0b", strokeWidth: "1.3" }), /* @__PURE__ */ React.createElement("path", { d: "M24 3 L24 5.5 M34 6 L32.5 8 M14 6 L15.5 8", stroke: "#f59e0b", strokeWidth: "1.6", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("circle", { cx: "8", cy: "34", r: "2", fill: "#fb923c" }), /* @__PURE__ */ React.createElement("circle", { cx: "40", cy: "34", r: "2", fill: "#dc2626" })),
  cloudSmall: /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 48 48", fill: "none", xmlns: "http://www.w3.org/2000/svg" }, /* @__PURE__ */ React.createElement("defs", null, /* @__PURE__ */ React.createElement("linearGradient", { id: "cldNaGrad", x1: "0", y1: "0", x2: "0", y2: "1" }, /* @__PURE__ */ React.createElement("stop", { offset: "0%", stopColor: "#e2e8f0" }), /* @__PURE__ */ React.createElement("stop", { offset: "100%", stopColor: "#cbd5e1" }))), /* @__PURE__ */ React.createElement("path", { d: "M36 28h-2.5A10 10 0 0 0 18 22a8 8 0 0 0-2 15.7h20a5 5 0 0 0 0-10z", fill: "url(#cldNaGrad)", stroke: "#94a3b8", strokeWidth: "1.2" }))
};
function AlmanacModal({ schedule, master, profile, roleSchedule, onClose }) {
  const today = /* @__PURE__ */ new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [viewMode, setViewMode] = useState("week");
  const [curYear, setCurYear] = useState(today.getFullYear());
  const [curMonth, setCurMonth] = useState(today.getMonth());
  const [weekOffset, setWeekOffset] = useState(0);
  const [selDate, setSelDate] = useState(todayStr);
  const [almanac, setAlmanac] = useState({});
  const [weatherCache, setWeatherCache] = useState(() => ALMANAC_WEATHER_CACHE);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [notePolishing, setNotePolishing] = useState(false);
  const [polishedNote, setPolishedNote] = useState("");
  const dateGroups = useMemo(() => {
    const m = {};
    (schedule.groups || []).forEach((g) => {
      if (g.date && !g.archived) {
        if (!m[g.date]) m[g.date] = [];
        m[g.date].push(g);
      }
    });
    return m;
  }, [schedule.groups]);
  const rowsById = useMemo(() => {
    const m = {};
    (master.rows || []).forEach((r) => {
      m[r.id] = r;
    });
    return m;
  }, [master.rows]);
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
      const shotRows = totalRows.filter((r) => (sceneState[r.id] || {}).status === "\u5DF2\u62CD");
      const shotScenes = shotRows.length;
      const shotPages = shotRows.reduce((s, r) => s + (r.fields?.pages || 0), 0);
      const plannedDays = groups.filter(
        (g) => g.date && !g.archived && g.sceneIds.some((sid) => {
          const r = rows.find((x) => x.id === sid);
          return r && !!r.fields[col.id];
        })
      ).sort((a, b) => a.date > b.date ? 1 : -1);
      const totalPlannedDays = plannedDays.length;
      const shotDays = plannedDays.filter(
        (g) => g.sceneIds.some((sid) => {
          const r = rows.find((x) => x.id === sid);
          return r && !!r.fields[col.id] && (sceneState[sid] || {}).status === "\u5DF2\u62CD";
        })
      ).length;
      const milestones = [];
      if (totalPlannedDays > 0 && shotDays > 0 && shotDays < totalPlannedDays && shotDays * 2 >= totalPlannedDays) {
        milestones.push({ type: "half-days", text: `\u5929\u6570\u8FC7\u534A ${shotDays}/${totalPlannedDays}\u5929` });
      }
      if (totalScenes > 0 && shotScenes > 0 && shotScenes < totalScenes && shotScenes * 2 >= totalScenes) {
        milestones.push({ type: "half-scenes", text: `\u573A\u6B21\u8FC7\u534A ${shotScenes}/${totalScenes}\u573A` });
      }
      if (totalPages > 0 && shotPages > 0 && shotPages < totalPages && shotPages * 2 >= totalPages) {
        milestones.push({ type: "half-pages", text: `\u9875\u6570\u8FC7\u534A` });
      }
      if (totalPlannedDays > 0 && shotDays >= totalPlannedDays && totalScenes > 0 && shotScenes < totalScenes) {
        milestones.push({ type: "wrap", text: `\u5373\u5C06\u6740\u9752` });
      }
      if (!milestones.length) return;
      const futureOrToday = plannedDays.filter((g) => g.date >= todayStr);
      const targetGroup = futureOrToday.length > 0 ? futureOrToday[0] : plannedDays[plannedDays.length - 1];
      if (!targetGroup) return;
      const ds = targetGroup.date;
      if (!result[ds]) result[ds] = [];
      result[ds].push({ role: col.label, milestones });
    });
    return result;
  }, [master, schedule, profile, roleSchedule, todayStr]);
  const getWeekDates = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() - d.getDay() + offset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const dd = new Date(d);
      dd.setDate(d.getDate() + i);
      return `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}-${String(dd.getDate()).padStart(2, "0")}`;
    });
  };
  const weekDates = getWeekDates(weekOffset);
  const weekLabel = (() => {
    const s = weekDates[0];
    const e = weekDates[6];
    return `${s.slice(5).replace("-", "/")} \u2013 ${e.slice(5).replace("-", "/")}`;
  })();
  useEffect(() => {
    fetch("/api/almanac").then((r) => r.json()).then(setAlmanac).catch(() => {
    });
  }, []);
  const saveAlmanac = (next) => {
    setAlmanac(next);
    fetch("/api/almanac", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ almanac: next }) }).catch(() => {
    });
  };
  const fetchWeather = async (date) => {
    if (weatherCache[date] || ALMANAC_WEATHER_CACHE[date]) {
      if (!weatherCache[date]) setWeatherCache((prev) => ({ ...prev, [date]: ALMANAC_WEATHER_CACHE[date] }));
      return;
    }
    const lodging = profile?.lodgings?.[0];
    const venue = lodging?.address || lodging?.name || "";
    if (!venue) return;
    setWeatherLoading(true);
    try {
      const r = await fetch("/api/weather", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ venue, date, mode: "auto" }) });
      const d = await r.json();
      if (d.ok) {
        ALMANAC_WEATHER_CACHE[date] = d;
        setWeatherCache((prev) => ({ ...prev, [date]: d }));
      }
    } catch {
    } finally {
      setWeatherLoading(false);
    }
  };
  useEffect(() => {
    fetchWeather(selDate);
  }, [selDate]);
  useEffect(() => {
    const dates = viewMode === "week" ? weekDates : Array.from({ length: new Date(curYear, curMonth + 1, 0).getDate() }, (_, i) => `${curYear}-${String(curMonth + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
    dates.forEach((ds) => {
      if (!dateGroups[ds]) return;
      const grps = dateGroups[ds];
      const hasOutdoor = grps.some((g) => (g.sceneIds || []).some((sid) => {
        const r = rowsById[sid];
        return r && (r.fields?.io || "").startsWith("\u5916");
      }));
      if (hasOutdoor) fetchWeather(ds);
    });
  }, [viewMode, weekOffset, curMonth, curYear]);
  const getDayWarnings = (ds) => {
    const grps = dateGroups[ds] || [];
    if (!grps.length) return null;
    const scenes = grps.flatMap((g) => (g.sceneIds || []).map((sid) => rowsById[sid]).filter(Boolean));
    const sceneCount = scenes.length;
    const pagesInt = scenes.reduce((s, r) => s + (r.fields?.pages || 0), 0);
    const outdoorScenes = scenes.filter((r) => (r.fields?.io || "").startsWith("\u5916"));
    const outdoorCount = outdoorScenes.length;
    let workload = null;
    if (sceneCount >= 10 || pagesInt >= 1500) workload = "crit";
    else if (sceneCount >= 6 || pagesInt >= 800) workload = "warn";
    let weather = null;
    const w = weatherCache[ds];
    if (w && outdoorCount > 0) {
      const desc = (w.dayweather || "") + (w.nightweather || "");
      const BAD_WEATHER = ["\u96E8", "\u96EA", "\u96F7", "\u51B0\u96F9", "\u6C99\u5C18", "\u5927\u98CE", "\u53F0\u98CE", "\u66B4"];
      if (BAD_WEATHER.some((k) => desc.includes(k))) weather = "rain";
      else {
        const power = parseInt(w.daypower) || 0;
        if (power >= 5) weather = "wind";
      }
    }
    const locSet = new Set(scenes.map((r) => (r.fields?.location || "").trim()).filter(Boolean));
    const turnover = locSet.size >= 3 ? "high" : null;
    const hasNight = scenes.some((r) => {
      const tod = r.fields?.tod || "";
      const io = r.fields?.io || "";
      return tod.includes("\u591C") || io.includes("\u591C");
    });
    const nightCount = scenes.filter((r) => {
      const tod = r.fields?.tod || "";
      const io = r.fields?.io || "";
      return tod.includes("\u591C") || io.includes("\u591C");
    }).length;
    const roleKeys = scenes.length ? Object.keys(scenes[0].fields || {}).filter((k) => k.startsWith("role_")) : [];
    const activeRoles = /* @__PURE__ */ new Set();
    scenes.forEach((r) => {
      roleKeys.forEach((k) => {
        if ((r.fields?.[k] || "").trim()) activeRoles.add(k);
      });
    });
    const actorCount = activeRoles.size;
    const actorDensity = actorCount >= 10 ? "high" : null;
    const heavyScene = scenes.find((r) => (r.fields?.pages || 0) >= 500);
    const heavyCount = scenes.filter((r) => (r.fields?.pages || 0) >= 500).length;
    let consecutive = 1;
    for (let i = 1; i < 14; i++) {
      const prev = new Date(ds);
      prev.setDate(prev.getDate() - i);
      const pds = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-${String(prev.getDate()).padStart(2, "0")}`;
      if (dateGroups[pds] && dateGroups[pds].length > 0) consecutive++;
      else break;
    }
    const streak = consecutive >= 6 ? "long" : null;
    return {
      workload,
      weather,
      outdoorCount,
      sceneCount,
      pagesInt,
      turnover,
      locCount: locSet.size,
      nightShoot: hasNight ? "yes" : null,
      nightCount,
      actorDensity,
      actorCount,
      heavyScene: heavyScene ? "yes" : null,
      heavyCount,
      maxPages: heavyScene?.fields?.pages || 0,
      streak,
      consecutive
    };
  };
  const polishNote = async () => {
    const note = (almanac[selDate]?.note || "").trim();
    if (!note) return;
    setNotePolishing(true);
    setPolishedNote("");
    try {
      const res = await fetch("/api/ai_polish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: note, mode: "polish" }) });
      const d = await res.json();
      if (d.ok) setPolishedNote(d.result);
      else alert(d.error || "\u6DA6\u8272\u5931\u8D25");
    } catch (e) {
      alert("\u8BF7\u6C42\u5931\u8D25: " + e);
    } finally {
      setNotePolishing(false);
    }
  };
  const updateNote = (val) => {
    saveAlmanac({ ...almanac, [selDate]: { ...almanac[selDate] || {}, note: val } });
    setPolishedNote("");
  };
  const firstDay = new Date(curYear, curMonth, 1).getDay();
  const daysInMonth = new Date(curYear, curMonth + 1, 0).getDate();
  const prevMonth = () => {
    if (curMonth === 0) {
      setCurYear((y) => y - 1);
      setCurMonth(11);
    } else setCurMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (curMonth === 11) {
      setCurYear((y) => y + 1);
      setCurMonth(0);
    } else setCurMonth((m) => m + 1);
  };
  const selAlmanac = almanac[selDate] || {};
  const selWeather = weatherCache[selDate];
  const selGroups = dateGroups[selDate] || [];
  const selScenes = selGroups.flatMap((g) => (g.sceneIds || []).map((sid) => rowsById[sid]).filter(Boolean));
  const lunarSel = toLunarDate(selDate);
  const builtinYiji = getBuiltinYiji(selDate);
  const score = builtinYiji.score;
  useEffect(() => {
    weekDates.forEach((ds) => fetchWeather(ds));
  }, [weekOffset]);
  const fmtTime = (iso) => {
    if (!iso) return "";
    const m = iso.match(/T(\d{2}:\d{2})/);
    return m ? m[1] : iso.slice(0, 5);
  };
  const RainBar = () => /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar" }, weekDates.map((ds) => {
    const w = weatherCache[ds];
    const isSel = ds === selDate;
    const isToday = ds === todayStr;
    const dayNum = parseInt(ds.slice(8), 10);
    const DOW = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"][new Date(ds).getDay()];
    const warn = getDayWarnings(ds);
    const sceneCount = warn?.sceneCount || 0;
    const lunar = toLunarDate(ds);
    const lunarShort = lunar.replace(/月/, "").replace("\u521D\u4E00", "\u6714").replace("\u5341\u4E94", "\u671B");
    return /* @__PURE__ */ React.createElement("div", { key: ds, className: `alm-rainbar-cell${isSel ? " is-selected" : ""}${isToday ? " is-today" : ""}`, onClick: () => setSelDate(ds) }, /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-dow" }, DOW), /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-day" }, dayNum), /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-lunar" }, lunarShort), w ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-svg" }, getWeatherIcon(w.dayweather)), /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-hi" }, w.daytemp, "\xB0"), /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-lo" }, w.nighttemp, "\xB0"), w.daywind && /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-wind" }, w.daypower, "\u7EA7")) : /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-na" }, WEATHER_SVG.default), sceneCount > 0 && /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-scenes" }, sceneCount, "\u573A"), /* @__PURE__ */ React.createElement("div", { className: "alm-rainbar-dots" }, warn?.workload === "crit" && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot crit", title: "\u8D85\u8F7D" }), warn?.workload === "warn" && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot warn", title: "\u5DE5\u4F5C\u91CF\u91CD" }), warn?.weather && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot weather", title: warn.weather === "rain" ? "\u5916\u666F\u96E8" : "\u5927\u98CE" }), warn?.turnover && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot turnover", title: `\u8F6C\u573A\u8FC7\u591A ${warn.locCount}\u5730` }), warn?.nightShoot && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot night", title: `\u591C\u620F ${warn.nightCount}\u573A` }), warn?.actorDensity && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot crowd", title: `\u6F14\u5458\u5BC6\u96C6 ${warn.actorCount}\u4EBA` }), warn?.heavyScene && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot heavy", title: `\u5927\u573A\u91CD\u573A ${warn.heavyCount}\u573A` }), warn?.streak && /* @__PURE__ */ React.createElement("span", { className: "alm-rainbar-dot streak", title: `\u8FDE\u7EED\u5DE5\u4F5C ${warn.consecutive}\u5929` })));
  }));
  const AlmWeekView = () => /* @__PURE__ */ React.createElement("div", { className: "alm-week-grid" }, weekDates.map((ds) => {
    const grps = dateGroups[ds] || [];
    const sceneCount = grps.reduce((n, g) => n + (g.sceneIds || []).length, 0);
    const yiji = getBuiltinYiji(ds);
    const lunar = toLunarDate(ds);
    const lunarShort = lunar.replace(/月/, "").replace("\u521D\u4E00", "\u6714").replace("\u5341\u4E94", "\u671B");
    const isToday = ds === todayStr;
    const isSel = ds === selDate;
    const dayNum = parseInt(ds.slice(8), 10);
    const DOW = ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"][new Date(ds).getDay()];
    const warn = getDayWarnings(ds);
    return /* @__PURE__ */ React.createElement("div", { key: ds, className: `alm-week-col${isToday ? " is-today" : ""}${isSel ? " is-selected" : ""}${warn?.workload === "crit" ? " has-warn-crit" : warn?.workload === "warn" ? " has-warn" : ""}${warn?.weather ? " has-warn-weather" : ""}`, onClick: () => setSelDate(ds) }, /* @__PURE__ */ React.createElement("div", { className: "alm-week-dow" }, DOW), /* @__PURE__ */ React.createElement("div", { className: "alm-week-daynum" }, dayNum), /* @__PURE__ */ React.createElement("div", { className: "alm-week-lunar" }, lunarShort), sceneCount > 0 && /* @__PURE__ */ React.createElement("div", { className: "alm-week-scenes-dot" }, sceneCount, "\u573A"), warn?.weather && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-badge weather" }, warn.weather === "rain" ? "\u{1F327} \u5916\u666F\u96E8" : "\u{1F4A8} \u5927\u98CE"), warn?.workload && /* @__PURE__ */ React.createElement("div", { className: `alm-warn-badge workload ${warn.workload}` }, warn.workload === "crit" ? "\u{1F534} \u8D85\u8F7D" : "\u{1F7E1} \u8F83\u91CD"), /* @__PURE__ */ React.createElement("div", { className: "alm-week-yiji" }, yiji.yi.slice(0, 2).map((t, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "alm-week-yi" }, t.replace("\u5B9C ", ""))), yiji.ji.slice(0, 2).map((t, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "alm-week-ji" }, t.replace("\u5FCC ", "")))));
  }));
  const AlmMonthView = () => /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "almanac-weekdays" }, ["\u65E5", "\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D"].map((w) => /* @__PURE__ */ React.createElement("div", { key: w, className: "almanac-weekday" }, w))), /* @__PURE__ */ React.createElement("div", { className: "almanac-grid" }, Array.from({ length: firstDay }).map((_, i) => /* @__PURE__ */ React.createElement("div", { key: "e" + i, className: "almanac-day-cell empty" })), Array.from({ length: daysInMonth }).map((_, i) => {
    const day = i + 1;
    const ds = `${curYear}-${String(curMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const lunar = toLunarDate(ds);
    const lunarShort = lunar.replace(/月/, "").replace("\u521D\u4E00", "\u6714").replace("\u5341\u4E94", "\u671B");
    const warn = getDayWarnings(ds);
    const warnClass = warn?.workload === "crit" ? " warn-crit" : warn?.workload === "warn" ? " warn-load" : "";
    const weatherClass = warn?.weather ? " warn-weather" : "";
    return /* @__PURE__ */ React.createElement("div", { key: day, className: `almanac-day-cell${ds === todayStr ? " is-today" : ""}${ds === selDate ? " is-selected" : ""}${dateGroups[ds] ? " has-scenes" : ""}${warnClass}${weatherClass}`, onClick: () => setSelDate(ds) }, /* @__PURE__ */ React.createElement("div", { className: "almanac-day-num" }, day), /* @__PURE__ */ React.createElement("div", { className: "almanac-day-lunar" }, lunarShort), /* @__PURE__ */ React.createElement("div", { className: "almanac-day-indicators" }, dateGroups[ds] && /* @__PURE__ */ React.createElement("div", { className: "almanac-day-dot" }), warn?.workload && /* @__PURE__ */ React.createElement("div", { className: `almanac-day-warn-dot workload ${warn.workload}`, title: warn.workload === "crit" ? "\u8D85\u8F7D" : "\u5DE5\u4F5C\u91CF\u8F83\u91CD" }), warn?.weather && /* @__PURE__ */ React.createElement("div", { className: "almanac-day-warn-dot weather", title: warn.weather === "rain" ? "\u5916\u666F\u96E8\u5929\u98CE\u9669" : "\u5927\u98CE\u9884\u8B66" }), warn?.nightShoot && /* @__PURE__ */ React.createElement("div", { className: "almanac-day-warn-dot night", title: "\u591C\u620F" }), warn?.turnover && /* @__PURE__ */ React.createElement("div", { className: "almanac-day-warn-dot turnover", title: "\u8F6C\u573A\u8FC7\u591A" }), warn?.streak && /* @__PURE__ */ React.createElement("div", { className: "almanac-day-warn-dot streak", title: `\u8FDE\u7EED${warn.consecutive}\u5929` })));
  })));
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal almanac-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "almanac-left" }, /* @__PURE__ */ React.createElement("div", { className: "alm-view-toggle" }, /* @__PURE__ */ React.createElement("button", { className: `alm-toggle-btn${viewMode === "week" ? " active" : ""}`, onClick: () => setViewMode("week") }, "\u5468"), /* @__PURE__ */ React.createElement("button", { className: `alm-toggle-btn${viewMode === "month" ? " active" : ""}`, onClick: () => setViewMode("month") }, "\u6708")), /* @__PURE__ */ React.createElement("div", { className: "almanac-month-nav" }, viewMode === "week" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setWeekOffset((o) => o - 1) }, "\u2039"), /* @__PURE__ */ React.createElement("span", { className: "almanac-month-label" }, weekLabel), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: () => setWeekOffset((o) => o + 1) }, "\u203A")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: prevMonth }, "\u2039"), /* @__PURE__ */ React.createElement("span", { className: "almanac-month-label" }, curYear, "\u5E74", curMonth + 1, "\u6708"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: nextMonth }, "\u203A"))), viewMode === "week" ? /* @__PURE__ */ React.createElement(RainBar, null) : /* @__PURE__ */ React.createElement(AlmMonthView, null), selWeather ? /* @__PURE__ */ React.createElement("div", { className: "alm-weather-strip" }, /* @__PURE__ */ React.createElement("div", { className: "alm-ws-icon" }, getWeatherIcon(selWeather.dayweather)), /* @__PURE__ */ React.createElement("div", { className: "alm-ws-info" }, /* @__PURE__ */ React.createElement("span", { className: "alm-ws-date" }, selDate.slice(5).replace("-", "/"), " \u5929\u6C14"), /* @__PURE__ */ React.createElement("span", { className: "alm-ws-temp" }, selWeather.daytemp, "\xB0 / ", selWeather.nighttemp, "\xB0"), /* @__PURE__ */ React.createElement("span", { className: "alm-ws-desc" }, selWeather.dayweather, selWeather.nightweather && selWeather.nightweather !== selWeather.dayweather ? ` \xB7 \u591C${selWeather.nightweather}` : "", selWeather.daywind ? `  ${selWeather.daywind}\u98CE${selWeather.daypower}\u7EA7` : "")), /* @__PURE__ */ React.createElement("button", { className: "icon-btn alm-weather-refresh", onClick: () => {
    delete ALMANAC_WEATHER_CACHE[selDate];
    setWeatherCache((p) => {
      const n = { ...p };
      delete n[selDate];
      return n;
    });
    setTimeout(() => fetchWeather(selDate), 50);
  } }, "\u21BA")) : /* @__PURE__ */ React.createElement("div", { className: "alm-weather-strip alm-weather-strip-na" }, /* @__PURE__ */ React.createElement("span", { className: "alm-wi-na" }, "\u6682\u65E0\u5929\u6C14\u6570\u636E")), /* @__PURE__ */ React.createElement("div", { className: "almanac-legend" }, /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot" }), " \u6709\u6392\u671F", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#f59e0b", marginLeft: 6 } }), " \u5DE5\u4F5C\u91CF\u91CD", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#ef4444", marginLeft: 6 } }), " \u8D85\u8F7D", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#38bdf8", marginLeft: 6 } }), " \u5916\u666F\u98CE\u9669", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#8b5cf6", marginLeft: 6 } }), " \u591C\u620F", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#f97316", marginLeft: 6 } }), " \u8F6C\u573A\u591A", /* @__PURE__ */ React.createElement("span", { className: "almanac-legend-dot", style: { background: "#f87171", marginLeft: 6 } }), " \u8FDE\u7EED\u5DE5\u4F5C")), /* @__PURE__ */ React.createElement("div", { className: "almanac-right" }, /* @__PURE__ */ React.createElement("div", { className: "almanac-right-header" }, /* @__PURE__ */ React.createElement("div", { className: "almanac-right-title" }, /* @__PURE__ */ React.createElement("span", { className: "almanac-right-date" }, selDate), lunarSel && /* @__PURE__ */ React.createElement("span", { className: "almanac-right-lunar" }, "\u519C\u5386 ", lunarSel)), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u2715")), (() => {
    const warn = getDayWarnings(selDate);
    const roleMilestones = roleMilestonesByDate[selDate] || [];
    const hasAny = warn && (warn.workload || warn.weather || warn.turnover || warn.nightShoot || warn.actorDensity || warn.heavyScene || warn.streak) || roleMilestones.length > 0;
    if (!hasAny) return null;
    return /* @__PURE__ */ React.createElement("div", { className: "alm-warn-panel" }, warn && warn.workload === "crit" && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row crit" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F534}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u8D85\u8F7D\u9884\u8B66"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929 ", warn.sceneCount, " \u573A \xB7 ", pageDisp(warn.pagesInt), " \u9875\uFF0C\u5DE5\u4F5C\u91CF\u6781\u91CD\uFF0C\u5EFA\u8BAE\u62C6\u5206\u6216\u8C03\u6574\u6392\u671F"))), warn && warn.workload === "warn" && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row warn" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F7E1}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u5DE5\u4F5C\u91CF\u8F83\u91CD"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929 ", warn.sceneCount, " \u573A \xB7 ", pageDisp(warn.pagesInt), " \u9875\uFF0C\u6CE8\u610F\u5408\u7406\u5B89\u6392\u62CD\u6444\u987A\u5E8F"))), warn && warn.weather === "rain" && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row weather" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F327}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u5916\u666F\u96E8\u5929\u98CE\u9669"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6709 ", warn.outdoorCount, " \u573A\u5916\u666F\uFF0C\u5929\u6C14\u9884\u62A5\u6709\u96E8/\u96EA\uFF0C\u5EFA\u8BAE\u51C6\u5907\u5907\u7528\u5185\u666F\u65B9\u6848"))), warn && warn.weather === "wind" && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row weather" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F4A8}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u5927\u98CE\u9884\u8B66"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6709 ", warn.outdoorCount, " \u573A\u5916\u666F\uFF0C\u98CE\u529B\u8F83\u5927\uFF0C\u6CE8\u610F\u6536\u97F3\u548C\u8BBE\u5907\u5B89\u5168"))), warn && warn.turnover && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row turnover" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F690}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u8F6C\u573A\u8FC7\u591A"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6D89\u53CA ", warn.locCount, " \u4E2A\u4E0D\u540C\u62CD\u6444\u5730\uFF0C\u8F66\u8F86\u4E0E\u7269\u6599\u8C03\u5EA6\u9700\u63D0\u524D\u89C4\u5212"))), warn && warn.nightShoot && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row night" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F319}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u591C\u620F\u9884\u544A"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6709 ", warn.nightCount, " \u573A\u591C\u620F\uFF0C\u6CE8\u610F\u706F\u5149\u65B9\u6848\u3001\u6536\u5DE5\u65F6\u95F4\u4E0E\u6B21\u65E5\u901A\u544A"))), warn && warn.actorDensity && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row crowd" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F465}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u6F14\u5458\u5BC6\u96C6"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6D89\u53CA ", warn.actorCount, " \u4F4D\u6F14\u5458\uFF0C\u901A\u544A\u5355\u4E0E\u5316\u5986/\u670D\u88C5\u6863\u671F\u9700\u4ED4\u7EC6\u6838\u5BF9"))), warn && warn.heavyScene && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row heavy" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F3AC}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u5927\u573A / \u91CD\u573A"), /* @__PURE__ */ React.createElement("span", null, "\u5F53\u5929\u6709 ", warn.heavyCount, " \u573A\u5927\u573A\u6B21\uFF08\u5355\u573A \u22655\u9875\uFF09\uFF0C\u9700\u7EC6\u81F4\u5206\u955C\u4E0E\u5145\u8DB3\u51C6\u5907\u65F6\u95F4"))), warn && warn.streak && /* @__PURE__ */ React.createElement("div", { className: "alm-warn-row streak" }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, "\u{1F525}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, "\u8FDE\u7EED\u5DE5\u4F5C ", warn.consecutive, " \u5929"), /* @__PURE__ */ React.createElement("span", null, "\u5267\u7EC4\u5DF2\u8FDE\u7EED\u6392\u671F ", warn.consecutive, " \u5929\u65E0\u4F11\uFF0C\u6CE8\u610F\u4EBA\u5458\u75B2\u52B3\u4E0E\u5B89\u5168\u98CE\u9669"))), roleMilestones.map((rm, ri) => {
      const hasWrap = rm.milestones.some((m) => m.type === "wrap");
      return /* @__PURE__ */ React.createElement("div", { key: ri, className: `alm-warn-row ${hasWrap ? "wrap" : "milestone"}` }, /* @__PURE__ */ React.createElement("span", { className: "alm-warn-icon" }, hasWrap ? "\u{1F3AC}" : "\u{1F3C1}"), /* @__PURE__ */ React.createElement("div", { className: "alm-warn-body" }, /* @__PURE__ */ React.createElement("strong", null, rm.role), /* @__PURE__ */ React.createElement("div", { className: "alm-tag-group" }, rm.milestones.map((m, mi) => /* @__PURE__ */ React.createElement("span", { key: mi, className: `alm-tag alm-tag-${m.type}` }, m.text)))));
    }));
  })(), /* @__PURE__ */ React.createElement("div", { className: "almanac-card" }, /* @__PURE__ */ React.createElement("div", { className: "alm-card-header" }, /* @__PURE__ */ React.createElement("div", { className: "alm-card-header-left" }, /* @__PURE__ */ React.createElement("span", { className: "alm-card-label" }, "\u4ECA\u65E5\u9EC4\u5386"), /* @__PURE__ */ React.createElement("span", { className: "alm-card-lunar" }, lunarSel), /* @__PURE__ */ React.createElement("div", { className: "alm-score-inline" }, [1, 2, 3, 4, 5].map((n) => /* @__PURE__ */ React.createElement("span", { key: n, className: `alm-star${n <= score ? " lit" : ""}${score >= 4 && n <= score ? " gold" : ""}${score === 5 && n <= score ? " red" : ""}` }, "\u2605")), /* @__PURE__ */ React.createElement("span", { className: "alm-score-text" }, score >= 5 ? "\u5927\u5409" : score >= 4 ? "\u5409" : score >= 3 ? "\u5E73" : "\u51F6")))), /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-row" }, /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-col yi" }, /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-head yi" }, "\u5B9C"), /* @__PURE__ */ React.createElement("div", { className: "alm-tags" }, builtinYiji.yi.map((item, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "alm-tag yi" }, item.replace("\u5B9C ", ""))))), /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-divider" }), /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-col ji" }, /* @__PURE__ */ React.createElement("div", { className: "alm-yiji-head ji" }, "\u5FCC"), /* @__PURE__ */ React.createElement("div", { className: "alm-tags" }, builtinYiji.ji.map((item, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "alm-tag ji" }, item.replace("\u5FCC ", "")))))), selWeather && (selWeather.sunrise || selWeather.sunset) && /* @__PURE__ */ React.createElement("div", { className: "alm-sun-strip" }, selWeather.sunrise && /* @__PURE__ */ React.createElement("span", { className: "alm-sun-chip" }, SUN_SVG.sunrise, " \u65E5\u51FA ", fmtTime(selWeather.sunrise)), selWeather.sunset && /* @__PURE__ */ React.createElement("span", { className: "alm-sun-chip" }, SUN_SVG.sunset, "  \u65E5\u843D ", fmtTime(selWeather.sunset)), selWeather.sunrise && selWeather.sunset && (() => {
    const [sh, sm] = fmtTime(selWeather.sunrise).split(":").map(Number);
    const [eh, em] = fmtTime(selWeather.sunset).split(":").map(Number);
    const mins = eh * 60 + em - (sh * 60 + sm);
    return mins > 0 ? /* @__PURE__ */ React.createElement("span", { className: "alm-sun-chip" }, SUN_SVG.daylength, " \u65E5\u7167 ", Math.floor(mins / 60), "h", mins % 60, "m") : null;
  })()), /* @__PURE__ */ React.createElement("div", { className: "alm-quote" }, getFilmQuote(selDate))), selScenes.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "almanac-scenes" }, /* @__PURE__ */ React.createElement("div", { className: "almanac-section-title", style: { marginBottom: 8, color: "var(--ink-2)" } }, "\u4ECA\u65E5\u573A\u6B21 \xB7 ", selScenes.length, "\u573A"), selScenes.map((r, i) => {
    const ji = r.fields?.ji || "";
    const ch = r.fields?.chang || "";
    return /* @__PURE__ */ React.createElement("div", { key: i, className: "almanac-scene-row" }, /* @__PURE__ */ React.createElement("code", { className: "almanac-scene-label" }, ji ? `${ji}-${ch}` : ch), /* @__PURE__ */ React.createElement("span", { className: "almanac-scene-name" }, (r.fields?.scene || "").slice(0, 20)), r.fields?.location && /* @__PURE__ */ React.createElement("span", { className: "almanac-scene-loc" }, "\u{1F4CD}", r.fields.location.slice(0, 16)));
  })), /* @__PURE__ */ React.createElement("div", { className: "almanac-notes" }, /* @__PURE__ */ React.createElement("div", { className: "almanac-section-title", style: { marginBottom: 8, color: "var(--ink-2)" } }, "\u5907\u6CE8"), /* @__PURE__ */ React.createElement("textarea", { className: "almanac-notes-textarea", placeholder: "\u8BB0\u5F55\u4ECA\u65E5\u62CD\u6444\u5907\u6CE8\u2026", value: selAlmanac.note || "", onChange: (e) => updateNote(e.target.value) }), /* @__PURE__ */ React.createElement("div", { className: "almanac-notes-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: polishNote, disabled: notePolishing || !(selAlmanac.note || "").trim() }, notePolishing ? "\u6DA6\u8272\u4E2D\u2026" : "\u2726 DeepSeek \u6DA6\u8272")), polishedNote && /* @__PURE__ */ React.createElement("div", { className: "almanac-polished" }, /* @__PURE__ */ React.createElement("div", { className: "almanac-polished-label" }, "\u6DA6\u8272\u7ED3\u679C\uFF1A"), /* @__PURE__ */ React.createElement("div", { className: "almanac-polished-text" }, polishedNote), /* @__PURE__ */ React.createElement("button", { className: "icon-btn", style: { marginTop: 6, fontSize: 11 }, onClick: () => updateNote(polishedNote) }, "\u91C7\u7528\u6B64\u7248\u672C"))))));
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
        body: JSON.stringify({ text: text.trim(), mode: "polish" })
      });
      const data = await resp.json();
      if (data.ok) {
        setAiResult(data.result);
      } else {
        setAiResult("[\u9519\u8BEF] " + (data.error || "\u672A\u77E5\u9519\u8BEF"));
      }
    } catch (e) {
      setAiResult("[\u9519\u8BEF] \u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25");
    }
    setLoading(false);
  };
  return /* @__PURE__ */ React.createElement("div", { className: "modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement("div", { className: "modal note-modal", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "\u4E2A\u4EBA\u5907\u6CE8"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      className: "note-textarea",
      value: text,
      onChange: (e) => setText(e.target.value),
      placeholder: "\u8F93\u5165\u5907\u6CE8\u5185\u5BB9\u2026",
      autoFocus: true
    }
  ), /* @__PURE__ */ React.createElement("div", { className: "ai-actions" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `icon-btn ai-btn ${loading ? "active" : ""}`,
      disabled: loading || !text.trim(),
      onClick: doPolish
    },
    loading ? "\u6DA6\u8272\u4E2D\u2026" : "DeepSeek \u6DA6\u8272"
  )), aiResult && /* @__PURE__ */ React.createElement("div", { className: "ai-result" }, /* @__PURE__ */ React.createElement("div", { className: "ai-result-text" }, aiResult), !aiResult.startsWith("[\u9519\u8BEF]") && /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary ai-adopt-btn", onClick: () => {
    setText(aiResult);
    setAiResult("");
  } }, "\u91C7\u7528")), /* @__PURE__ */ React.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ React.createElement("button", { className: "icon-btn", onClick: onClose }, "\u53D6\u6D88"), /* @__PURE__ */ React.createElement("button", { className: "icon-btn primary", onClick: () => {
    onSave(text);
    onClose();
  } }, "\u4FDD\u5B58"))));
}
function Toast({ message, action, onClose, variant }) {
  const duration = variant === "undo" ? 1800 : 8e3;
  useEffect(() => {
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [onClose, duration]);
  if (variant === "undo") {
    return /* @__PURE__ */ React.createElement("div", { className: "toast toast-undo" }, /* @__PURE__ */ React.createElement("span", { className: "toast-msg" }, message));
  }
  return /* @__PURE__ */ React.createElement("div", { className: "toast" }, /* @__PURE__ */ React.createElement("span", { className: "toast-msg" }, message), action && /* @__PURE__ */ React.createElement("button", { className: "toast-action", onClick: action.onClick }, action.label), /* @__PURE__ */ React.createElement("button", { className: "toast-action", onClick: onClose }, "\u5173\u95ED"));
}
