import { Diagram } from "./Evidence";

import { roles, education } from "./career";

function Highlights({items}) {
  if (!items) return null;
  return <div className="role-results">{items.map(([value,label])=>
    <div key={label}><b>{value}</b><span>{label}</span></div>)}</div>;
}

export function CareerLinks() {
  return <article className="proof career-overview swap">
    <div className="proof-heading"><strong>Career at a glance</strong></div>
    <ol>
      {roles.map(({id,company,title,dates})=><li key={id}>
        <a href={"#"+id} data-reading="source">
          <small>{dates}</small>
          <b>{title}</b>
          <span>{company} ↓</span>
        </a>
      </li>)}
    </ol>
    <a href="#education" className="education-link">
      <b>Education ↓</b>
      {education.map(({degree})=><span key={degree}>{degree}</span>)}
    </a>
  </article>;
}

export function Experience({order,active,evidence,hasAnswer}) {
  function priority(role, topic) {
    const index = order.indexOf(role.id+"/"+topic);
    return index < 0 ? order.length : index;
  }
  return <section id="experience" className="experience">
    <div className="section-title"><h2>Experience</h2><a className="link" href="#content" aria-live="polite">{hasAnswer ? "Read your answer ↑" : "Ask about my work ↑"}</a></div>
    <div className="roles">
      {roles.map(role => <article id={role.id} key={role.id}>
        <div className="role-meta">
          <div className="role-info"><h3>{role.company}</h3>
          <span>{role.dates}</span><span>{role.place}{role.arrangement && " · "+role.arrangement}</span></div>
          {evidence?.url==="#"+role.id ? <figure className="role-evidence swap" key={evidence.id}>
            <figcaption>{evidence.title.replace(" · CV","")}</figcaption>
            <div className="diagram"><Diagram visual={evidence.visual}/></div>
          </figure> : <Highlights items={role.highlights}/>}
        </div>
        <div className="role-story">
          <h4>{role.title}</h4>
          <p>{role.lead}</p>
          {role.work && <dl>{[...role.work].sort(([a],[b])=>priority(role,a)-priority(role,b)).map(([topic,description]) =>
            <div key={topic} data-passage="prose" data-observe={role.id+"/"+topic} className={active===role.id+"/"+topic?"tracking":""}><dt>{topic}</dt><dd>{description}</dd></div>)}</dl>}
        </div>
      </article>)}
    </div>
    <section id="education" aria-labelledby="degree-heading">
      <h2 id="degree-heading">Education</h2>
      {education.map(item=><div className="degree" key={item.degree}>
        <span>{item.dates}</span>
        <div><h3>{item.degree}</h3><p>{item.school}</p>{item.project && <p>{item.project}</p>}</div>
      </div>)}
      <div className="recognition" id="recognition"><span>2017 – 2018</span><div><h3>T-Hub Young Innovator</h3>
        <p>Pet Me earned this recognition in 2017. I presented the project at IEEE IACC the following year.</p></div></div>
    </section>
  </section>;
}
