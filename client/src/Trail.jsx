// The trail: where the line being read is, as a row of nodes above the dial,
// shelf › division › book › group › chapter, each a button. It comes in several
// designs (settings → trail designs); the design is a class on the row and the
// stylesheet does the rest, so every design shares one markup.

export const TRAIL_STYLES = [
  { id: "pills", name: "Pills", hint: "Separate dark pills with a step between, the chapter in gold." },
  { id: "chain", name: "Chain", hint: "One dark capsule, the nodes divided by hairlines, the chapter a gold cap at its end." },
  { id: "stack", name: "Stack", hint: "One node under another, ranged right, the chapter at the foot nearest the dial." },
  { id: "stairs", name: "Stairs", hint: "The stack stepped: each node a step further right, down to the chapter." },
  { id: "ghost", name: "Ghost", hint: "Plain text on the page, no pills; a slash between, the chapter alone in a gold disc." },
  { id: "ribbon", name: "Ribbon", hint: "Chevron segments locked together like a ribbon, darkening toward the gold chapter." },
  { id: "tags", name: "Tags", hint: "Small spaced capitals in bordered tags, the chapter a large gold number." },
];

export function Trail({ nodes, design = "pills", holding = false, style, nodeProps, onNode, className = "" }) {
  return (
    <div className={`steps-trail trail-${design} ${holding ? "holding" : ""} ${className}`} style={style} role="navigation" aria-label="Where you are">
      {nodes.map((n, i) => (<span key={n.key} className="steps-step">{i > 0 && <i aria-hidden="true" />}
        <button type="button" className={`steps-node node-${n.key} ${i === nodes.length - 1 ? "last" : ""}`} aria-label={n.aria ?? n.label} {...(nodeProps ?? {})} onClick={(e) => onNode?.(n, e)}>{n.label}</button>
      </span>))}
    </div>
  );
}
