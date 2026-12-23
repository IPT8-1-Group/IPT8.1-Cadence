<script lang="ts" setup>
import { onBeforeUnmount, onMounted } from 'vue'
import LandingNavbar from '@/components/layout/LandingNavbar.vue'
import LandingFooter from '@/components/layout/FooterLanding.vue'

let observer: IntersectionObserver | null = null

onMounted(() => {
  const els = document.querySelectorAll<HTMLElement>('.landing [data-reveal]')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!('IntersectionObserver' in window) || reduced) {
    els.forEach((el) => el.classList.add('is-visible'))
    return
  }
  observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        observer?.unobserve(entry.target)
      }),
    { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
  )
  els.forEach((el) => observer?.observe(el))
})

onBeforeUnmount(() => observer?.disconnect())

import { lessonMinutes } from '@/utils/planningTime.ts'

const flow = [
  { icon: 'fa-solid fa-cubes-stacked', title: 'Modul erfassen', text: 'Nummer, Titel, Beschreibung und Lernziele festhalten.' },
  { icon: 'fa-solid fa-graduation-cap', title: 'Klasse anlegen', text: 'Klassenname, Anzahl Kurstage, erster Unterrichtstag und Zeiten – Cadence erstellt die Kurstage.' },
  { icon: 'fa-regular fa-calendar', title: 'Grob planen', text: 'Wochentage festlegen und Themen per Drag & Drop auf die Kurstage verteilen.' },
  { icon: 'fa-solid fa-pen-ruler', title: 'Fein planen', text: 'Jeden Tag Zeile für Zeile mit Dauer, Methode und Mittel planen.' },
]

import { getModuleIcon } from '@/utils/moduleIcon.ts'

const exampleModules = [
  { code: '117', title: 'Informatik- und Netzinfrastruktur realisieren', courses: 2 },
  { code: '164', title: 'Datenbanken erstellen und Daten einfügen', courses: 3 },
  { code: '293', title: 'Webauftritt erstellen und veröffentlichen', courses: 1 },
]
const exampleObjectives = [
  'Netzwerkkomponenten und ihre Aufgaben beschreiben',
  'IPv4-Adressen und Subnetze für ein KMU planen',
  'Switches und Endgeräte konfigurieren und dokumentieren',
]
const exampleStats = [
  { icon: 'fa-solid fa-graduation-cap', value: 2, label: 'Kurse' },
  { icon: 'fa-regular fa-calendar', value: 24, label: 'Planungstage' },
  { icon: 'fa-regular fa-file-lines', value: 86, label: 'Feinplanungen' },
]

const outlineClasses = ['IMS24a', 'IMS24b']
const outlineGroups = [
  {
    label: '1. Tag',
    rows: [
      { title: 'Netzwerkgrundlagen', desc: 'OSI-Modell und Komponenten', dates: ['Mo, 4.11.', 'Do, 7.11.'] },
      { title: 'Netzwerkplan lesen', desc: 'Topologien skizzieren', dates: ['Mo, 4.11.', 'Do, 7.11.'] },
    ],
  },
  {
    label: '2. Tag',
    rows: [
      { title: 'IPv4-Adressierung', desc: 'Aufbau einer Adresse', dates: ['Mo, 11.11.', 'Do, 14.11.'], dragging: true },
      { title: 'Subnetting', desc: 'Subnetze für ein KMU', dates: ['Mo, 11.11.', 'Do, 14.11.'] },
    ],
  },
]

import type { OutlineScheduleRow } from '@/types/grobplanung'
import { buildOutlineLessons } from '@/utils/outlineLessons.ts'

const dayTopics = [
  { id: 1, title: 'IPv4-Adressierung', desc: 'Aufbau einer Adresse, Subnetzmaske' },
  { id: 2, title: 'Subnetting', desc: 'Subnetze für ein KMU berechnen' },
]
const dayRows: OutlineScheduleRow[] = dayTopics.map((topic) => ({
  key: `topic-${topic.id}`,
  topic: { ...topic, fk_course: null, fk_module: 1, day_index: 0, position: topic.id - 1 },
  topics: new Map(),
  sessions: new Map(),
}))
const dayAvailable = 90
const dayLessons = buildOutlineLessons(dayRows, '08:00')

import { computed, ref } from 'vue'
import { splitLessonSegments } from '@/utils/outlineLessons.ts'

type Entry = { id: number; topic: string; desc: string; dur: number; method: string; medium: string }

const baseEntries: Entry[] = [
  { id: 1, topic: 'Einstieg', desc: 'Repetition OSI-Modell', dur: 10, method: 'Plenum', medium: 'Whiteboard' },
  { id: 2, topic: 'Input', desc: 'Aufbau einer IPv4-Adresse', dur: 20, method: 'Plenum', medium: 'Beamer' },
  { id: 3, topic: 'Übung', desc: 'Subnetze berechnen', dur: 35, method: 'Partnerarbeit', medium: 'Arbeitsblatt' },
  { id: 4, topic: 'Besprechung', desc: 'Lösungen vergleichen', dur: 15, method: 'Gruppenarbeit', medium: 'Whiteboard' },
  { id: 5, topic: 'Abschluss', desc: 'Lernjournal ergänzen', dur: 10, method: 'Einzelarbeit', medium: 'Arbeitsblatt' },
]
const extraEntry: Entry = { id: 6, topic: 'Vertiefung', desc: 'Zusatzaufgabe VLSM', dur: 15, method: 'Einzelarbeit', medium: 'Arbeitsblatt' }

const demoLabels = ['Ausgangslage', 'Umgestellt', 'Zeile ergänzt']
const demoStep = ref(0)

const reorderedEntries = [baseEntries[0]!, baseEntries[2]!, baseEntries[1]!, ...baseEntries.slice(3)]
const demoEntrySets: Entry[][] = [baseEntries, reorderedEntries, [...reorderedEntries, extraEntry]]

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

const demoStates = demoEntrySets.map((entries) => {
  let offset = 0
  const rows = entries.map((entry) => {
    const from = offset
    offset += entry.dur
    return {
      ...entry,
      timeRange: `${clock(480 + from)} – ${clock(480 + offset)}`,
      segments: splitLessonSegments(from, offset, dayLessons),
      over: offset > dayAvailable,
    }
  })
  return { rows, total: offset, over: offset - dayAvailable }
})

const demoRows = computed(() => demoStates[demoStep.value]?.rows ?? [])

let demoTimer: number | undefined
function setDemo(step: number) {
  window.clearInterval(demoTimer)
  demoStep.value = step
}
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  demoTimer = window.setInterval(() => (demoStep.value = (demoStep.value + 1) % 3), 3800)
})
onBeforeUnmount(() => window.clearInterval(demoTimer))
</script>

<template>
  <div class="landing">
    <LandingNavbar />

    <main>
      <section class="lp-hero">
        <div class="lp-hero__glow" aria-hidden="true"></div>
        <div class="lp-hero__grid" aria-hidden="true"></div>

        <div class="lp-container lp-hero__content">
          <div class="lp-float lp-float--date" aria-hidden="true">
            <span class="lp-float__weekday">Montag</span>
            <span class="lp-float__day">4</span>
            <span class="lp-float__month">November</span>
          </div>
          <div class="lp-float lp-float--module" aria-hidden="true">
            <span class="lp-float__icon"><i class="fa-solid fa-cubes-stacked"></i></span>
            <span><strong>Modul 117</strong><small>2 Klassen · 24 Planungstage</small></span>
          </div>
          <div class="lp-float lp-float--goals" aria-hidden="true">
            <span class="lp-float__icon lp-float__icon--accent"><i class="fa-solid fa-bullseye"></i></span>
            <span><strong>Lernziele</strong><small>3 erfasst</small></span>
          </div>
          <div class="lp-float lp-float--time" aria-hidden="true">
            <i class="fa-regular fa-clock"></i>
            <strong>{{ lessonMinutes }} min</strong>
          </div>

          <p class="lp-eyebrow lp-eyebrow--pill" data-reveal>
            <span class="lp-dot"></span> Unterrichtsplanung für Lehrpersonen
          </p>

          <h1 class="lp-hero__title" data-reveal>
            Unterricht, der<br />
            im <span class="lp-mark">Flow</span> bleibt.
          </h1>

          <p class="lp-hero__lead" data-reveal>
            Vom Modul über die Grobplanung bis zur einzelnen Zeile in der Feinplanung – Cadence hält
            deine Unterrichtsplanung an einem Ort zusammen.
          </p>

          <div class="lp-hero__actions" data-reveal>
            <RouterLink to="/register" class="lp-btn lp-btn--primary lp-btn--lg">
              Zugang anfragen <i class="fa-solid fa-arrow-right"></i>
            </RouterLink>
            <a href="#funktionen" class="lp-btn lp-btn--ghost lp-btn--lg">Funktionen entdecken</a>
          </div>

          <p class="lp-hero__note" data-reveal>
            <i class="fa-solid fa-circle-info"></i> Zugänge werden nach Prüfung freigeschaltet.
          </p>
        </div>

        <div id="ablauf" class="lp-container lp-flow-wrap">
          <ol class="lp-steps">
            <li v-for="(s, i) in flow" :key="s.title" class="lp-step" data-reveal
              :style="{ transitionDelay: i * 90 + 'ms' }">
              <span class="lp-step__num">0{{ i + 1 }}</span>
              <span class="lp-step__icon"><i :class="s.icon"></i></span>
              <h3>{{ s.title }}</h3>
              <p>{{ s.text }}</p>
            </li>
          </ol>
        </div>
      </section>

      <section id="funktionen" class="lp-section">
        <div class="lp-container">
          <div class="lp-section__head" data-reveal>
            <p class="lp-eyebrow">Funktionen</p>
            <h2 class="lp-h2">Alles, was du zum Planen brauchst.</h2>
            <p class="lp-lead">Weniger Verwaltungsaufwand. Mehr Zeit für guten Unterricht.</p>
          </div>

          <div class="lp-bento">
            <article class="lp-card lp-bento__a" data-reveal>
              <div class="lp-card__icon"><i class="fa-solid fa-cubes-stacked"></i></div>
              <h3>Alle Module. Ein Überblick.</h3>
              <p>Erfasse Module mit Nummer, Titel und Beschreibung und finde jede Planung mit einem Klick wieder.</p>
              <div class="lp-mini">
                <div class="lp-mini__head">
                  <span>Module verwalten</span>
                  <span class="lp-mini__add"><i class="fa-solid fa-plus"></i> Neues Modul</span>
                </div>
                <div v-for="(m, i) in exampleModules" :key="m.code" class="lp-mini__row"
                  :class="{ 'is-hover': i === 0 }">
                  <span class="lp-mini__icon"><i :class="getModuleIcon(m.title)"></i></span>
                  <span class="lp-mini__title">{{ m.code }} - {{ m.title }}</span>
                  <span class="lp-chip">{{ m.courses }} {{ m.courses === 1 ? 'Kurs' : 'Kurse' }}</span>
                  <i class="fa-solid fa-angle-right lp-mini__arrow"></i>
                </div>
              </div>
            </article>

            <article class="lp-card lp-bento__b" data-reveal>
              <div class="lp-card__icon lp-card__icon--accent"><i class="fa-solid fa-graduation-cap"></i></div>
              <h3>Klasse anlegen, Kurstage erhalten.</h3>
              <p>Gib Anzahl Kurstage, ersten Unterrichtstag und Zeiten ein – Cadence erstellt die Kurstage nach den
                Wochentagen deiner Grobplanung.</p>
              <div class="lp-form">
                <div class="lp-form__field lp-form__field--wide">
                  <span>Klassenname</span><strong>IMS24a</strong>
                </div>
                <div class="lp-form__field"><span>Anzahl Kurstage</span><strong>12</strong></div>
                <div class="lp-form__field"><span>Erster Unterrichtstag</span><strong>02.11.2026</strong></div>
                <div class="lp-form__field"><span>Startzeit</span><strong>08:00</strong></div>
                <div class="lp-form__field"><span>Endzeit</span><strong>09:30</strong></div>
                <p class="lp-form__note">
                  <i class="fa-solid fa-circle-info"></i> Weitere Kurstage folgen den gewählten Wochentagen.
                </p>
              </div>
            </article>

            <article class="lp-card lp-bento__c" data-reveal>
              <div class="lp-card__icon lp-card__icon--success"><i class="fa-solid fa-bullseye"></i></div>
              <h3>Lernziele immer im Blick.</h3>
              <p>Die Lernziele des Moduls stehen in der Feinplanung direkt neben jedem Unterrichtstag.</p>
              <div class="lp-goals">
                <div class="lp-goals__head"><strong>Lernziele</strong><span>{{ exampleObjectives.length }} Ziele</span>
                </div>
                <div v-for="(goal, i) in exampleObjectives" :key="goal" class="lp-goals__row">
                  <span class="lp-goals__num">{{ i + 1 }}</span>
                  <span>{{ goal }}</span>
                </div>
              </div>
            </article>

            <article class="lp-card lp-bento__d" data-reveal>
              <div class="lp-card__icon"><i class="fa-solid fa-chart-simple"></i></div>
              <h3>Den Stand jedes Moduls kennen.</h3>
              <p>Kurse, Planungstage und Feinplanungen – du siehst sofort, wie weit deine Planung ist.</p>
              <div class="lp-statlist">
                <div v-for="s in exampleStats" :key="s.label" class="lp-statlist__item">
                  <span class="lp-statlist__icon"><i :class="s.icon"></i></span>
                  <span><strong>{{ s.value }}</strong><small>{{ s.label }}</small></span>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section id="planung" class="lp-section lp-section--tight">
        <div class="lp-container lp-split">
          <div class="lp-split__visual" data-reveal>
            <div class="lp-panel">
              <div class="lp-panel__head">
                <div class="lp-panel__title">
                  <span class="lp-code lp-code--lg">117</span>
                  <strong>Grobplanung</strong>
                </div>
                <div class="lp-weeknav">
                  <span><i class="fa-solid fa-angle-left"></i></span>
                  <strong><i class="fa-regular fa-calendar"></i> 4.–14. Nov. <em>KW 45</em></strong>
                  <span><i class="fa-solid fa-angle-right"></i></span>
                </div>
              </div>

              <div class="lp-outline">
                <div class="lp-outline__row lp-outline__row--head">
                  <span>Lektion</span><span>Inhalt</span>
                  <span v-for="c in outlineClasses" :key="c">{{ c }}</span>
                </div>
                <template v-for="group in outlineGroups" :key="group.label">
                  <div class="lp-outline__group">{{ group.label }}</div>
                  <div v-for="(row, i) in group.rows" :key="row.title" class="lp-outline__row">
                    <span class="lp-outline__num">{{ i + 1 }}</span>
                    <span class="lp-topic" :class="{ 'is-dragging': row.dragging }">
                      <i class="fa-solid fa-grip-vertical"></i>
                      <span><strong>{{ row.title }}</strong><small>{{ row.desc }}</small></span>
                      <i v-if="row.dragging" class="fa-solid fa-arrow-pointer lp-topic__cursor"></i>
                    </span>
                    <span v-for="(d, ci) in row.dates" :key="ci" class="lp-outline__date"><i class="lp-dot"></i>{{ d
                    }}</span>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <div class="lp-split__text" data-reveal>
            <p class="lp-eyebrow">Grobplanung</p>
            <h2 class="lp-h2 lp-h2--left">Grosse Ideen.<br />Klar geplant.</h2>
            <p class="lp-lead lp-lead--left">
              Lege die Themen eines Moduls fest und ziehe sie auf die Planungstage. Mehrere Klassen laufen
              parallel – jede mit ihren eigenen Terminen.
            </p>
            <ul class="lp-checks">
              <li><span><i class="fa-solid fa-up-down-left-right"></i></span> Themen per Drag &amp; Drop verteilen</li>
              <li><span><i class="fa-regular fa-calendar"></i></span> Kurstage pro Woche und Wochentage festlegen</li>
              <li><span><i class="fa-solid fa-table-columns"></i></span> Termine mehrerer Klassen im Blick</li>
              <li><span><i class="fa-regular fa-file"></i></span> Kurskontrolle pro Klasse erfassen</li>
            </ul>
          </div>
        </div>
      </section>

      <section class="lp-section lp-section--tight">
        <div class="lp-container lp-split lp-split--reverse">
          <div class="lp-split__text" data-reveal>
            <p class="lp-eyebrow">Feinplanung</p>
            <h2 class="lp-h2 lp-h2--left">Jedes Detail zählt.</h2>
            <p class="lp-lead lp-lead--left">
              Für jeden Kurstag siehst du die Lektionen aus der Grobplanung und wie viel Zeit dir zur
              Verfügung steht. Darunter planst du den Ablauf Zeile für Zeile.
            </p>
            <div class="lp-stats">
              <div><strong>Eine Lektion pro Thema</strong><span>à {{ lessonMinutes }} Min, aus der Grobplanung</span>
              </div>
              <div><strong>Lernziele daneben</strong><span>immer im Blick beim Planen</span></div>
            </div>
          </div>

          <div class="lp-split__visual" data-reveal>
            <div class="lp-panel">
              <div class="lp-panel__head">
                <div class="lp-panel__title">
                  <strong>Tagesübersicht</strong>
                  <span class="lp-chip"><i class="lp-dot lp-dot--pulse"></i> Tag 2 von 12</span>
                </div>
                <div class="lp-budget">
                  <div class="lp-budget__bar">
                    <span
                      :style="{ width: Math.min(100, ((dayLessons.length * lessonMinutes) / dayAvailable) * 100) + '%' }"></span>
                  </div>
                  <strong>{{ dayLessons.length * lessonMinutes }}</strong>&nbsp;von {{ dayAvailable }} min
                </div>
              </div>
              <p class="lp-panel__date">Montag, 11. November 2026</p>

              <div class="lp-daystats">
                <div><span><i class="fa-solid fa-person-chalkboard"></i></span>
                  <p><strong>{{ dayLessons.length }}</strong>Lektionen</p>
                </div>
                <div><span><i class="fa-regular fa-clock"></i></span>
                  <p><strong>{{ dayAvailable }} Min</strong>Verfügbare Zeit</p>
                </div>
              </div>

              <div class="lp-lessons">
                <div v-for="l in dayLessons" :key="l.start" class="lp-block lp-block--lesson"
                  :style="{ '--c': l.color }">
                  <div class="lp-block__meta">
                    <span><i class="lp-dot"></i>Lektion {{ l.number }}</span>
                    <span>{{ l.start }} – {{ l.end }}</span>
                  </div>
                  <strong>{{ l.title }}</strong>
                  <small>{{ l.description }}</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="lp-section lp-change">
        <div class="lp-container">
          <div class="lp-section__head" data-reveal>
            <p class="lp-eyebrow">Unterrichtsablauf</p>
            <h2 class="lp-h2">Pläne ändern sich.<br />Cadence rechnet mit.</h2>
            <p class="lp-lead">
              Verschiebe eine Zeile oder füge eine hinzu – Zeiten und Lektionen werden automatisch neu
              berechnet. Wird es zu viel, siehst du es sofort.
            </p>
          </div>

          <div class="lp-switch" data-reveal role="tablist" aria-label="Beispiel Unterrichtsablauf">
            <button v-for="(label, i) in demoLabels" :key="label" type="button" role="tab"
              :aria-selected="demoStep === i" :class="{ 'is-active': demoStep === i }" @click="setDemo(i)">
              {{ label }}
            </button>
            <span class="lp-switch__thumb" :style="{ transform: `translateX(${demoStep * 100}%)` }"></span>
          </div>

          <div class="lp-schedule" data-reveal>
            <div class="lp-schedule__head">
              <div class="lp-panel__title">
                <strong>Unterrichtsablauf</strong>
                <span class="lp-chip lp-chip--outline">Mo, 11. Nov · 08:00 – 09:30</span>
              </div>
              <span class="lp-stack lp-stack--end">
                <span v-for="(state, s) in demoStates" :key="s" class="lp-chip"
                  :class="[state.over > 0 ? 'lp-chip--error' : 'lp-chip--success', { 'is-hidden': s !== demoStep }]"
                  :aria-hidden="s !== demoStep">
                  {{ state.total }} Min. geplant<template v-if="state.over > 0"> · {{ state.over }} Min.
                    überplant</template>
                </span>
              </span>
            </div>

            <div class="lp-table">
              <div class="lp-table__row lp-table__row--head">
                <span>Zeit total</span><span class="hide-sm">Zeit Lektion</span><span>Inhalt</span>
                <span class="hide-md">Methode</span><span class="hide-md">Mittel</span>
              </div>
              <div class="lp-stack">
                <TransitionGroup name="lp-list" tag="div">
                  <div v-for="r in demoRows" :key="r.id" class="lp-table__row"
                    :class="{ 'is-focus': demoStep > 0 && r.id === 3, 'is-over': r.over }">
                    <span class="lp-min"><i class="fa-solid fa-grip-vertical lp-grip"></i>{{ r.timeRange }}</span>
                    <span class="hide-sm lp-segs">
                      <span v-for="seg in r.segments" :key="seg.key" class="lp-seg" :style="{ '--c': seg.color }">
                        <i class="lp-dot"></i><span><b>{{ seg.title }}</b>{{ seg.range }}</span>
                      </span>
                    </span>
                    <span><strong>{{ r.topic }} <em>{{ r.dur }} Min</em></strong><small>{{ r.desc }}</small></span>
                    <span class="hide-md"><span class="lp-tag">{{ r.method }}</span></span>
                    <span class="hide-md">{{ r.medium }}</span>
                  </div>
                </TransitionGroup>
                <div v-for="(state, s) in demoStates" :key="s" class="is-hidden" aria-hidden="true">
                  <div v-for="r in state.rows" :key="r.id" class="lp-table__row">
                    <span class="lp-min"><i class="fa-solid fa-grip-vertical lp-grip"></i>{{ r.timeRange }}</span>
                    <span class="hide-sm lp-segs">
                      <span v-for="seg in r.segments" :key="seg.key" class="lp-seg" :style="{ '--c': seg.color }">
                        <i class="lp-dot"></i><span><b>{{ seg.title }}</b>{{ seg.range }}</span>
                      </span>
                    </span>
                    <span><strong>{{ r.topic }} <em>{{ r.dur }} Min</em></strong><small>{{ r.desc }}</small></span>
                    <span class="hide-md"><span class="lp-tag">{{ r.method }}</span></span>
                    <span class="hide-md">{{ r.medium }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="lp-pills" data-reveal>
            <span><i class="fa-solid fa-up-down-left-right"></i> Drag &amp; Drop</span>
            <span><i class="fa-regular fa-clock"></i> Automatische Zeitberechnung</span>
            <span><i class="fa-solid fa-triangle-exclamation"></i> Hinweis bei Überplanung</span>
          </div>
        </div>
      </section>

      <section class="lp-container lp-cta-wrap">
        <div class="lp-cta" data-reveal>
          <div class="lp-cta__deco" aria-hidden="true">
            <span></span><span></span><span></span><span></span>
          </div>
          <h2>Mehr Zeit für Unterricht.<br /><span>Weniger Zeit für Planung.</span></h2>
          <p>Stelle eine Zugangsanfrage. Nach der Prüfung erhältst du einen Link, um dein Passwort zu setzen.</p>
          <div class="lp-cta__actions">
            <RouterLink to="/register" class="lp-btn lp-btn--inverse lp-btn--lg">
              Zugang anfragen <i class="fa-solid fa-arrow-right"></i>
            </RouterLink>
            <RouterLink to="/login" class="lp-btn lp-btn--inverse-ghost lp-btn--lg">Anmelden</RouterLink>
          </div>
        </div>
      </section>
    </main>

    <LandingFooter />
  </div>
</template>

<style scoped>
.landing {
  --lp-radius: 20px;
  --lp-shadow-sm: 0 1px 2px color-mix(in srgb, var(--text-color) 6%, transparent);
  --lp-shadow:
    0 1px 2px color-mix(in srgb, var(--text-color) 5%, transparent),
    0 12px 32px -12px color-mix(in srgb, var(--primary-color) 22%, transparent);
  --lp-shadow-lg:
    0 2px 4px color-mix(in srgb, var(--text-color) 4%, transparent),
    0 40px 80px -24px color-mix(in srgb, var(--primary-color) 30%, transparent);
  --lp-ease: cubic-bezier(0.22, 1, 0.36, 1);
  font-family: var(--font-family);
  color: var(--text-color);
  background: var(--background-color);
  overflow-x: clip;
  -webkit-font-smoothing: antialiased;
}

.landing [id] {
  scroll-margin-top: 88px;
}

.lp-container {
  width: 100%;
  max-width: 1200px;
  margin-inline: auto;
  padding-inline: 24px;
}

a {
  color: inherit;
  text-decoration: none;
}

[data-reveal] {
  opacity: 0;
  transform: translateY(24px);
  transition:
    opacity 0.8s var(--lp-ease),
    transform 0.8s var(--lp-ease);
}

[data-reveal].is-visible {
  opacity: 1;
  transform: none;
}

.lp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-weight: 600;
  font-size: 15px;
  border-radius: 999px;
  padding: 12px 22px;
  border: 1px solid transparent;
  transition:
    transform 0.25s var(--lp-ease),
    box-shadow 0.25s var(--lp-ease),
    background 0.25s,
    border-color 0.25s,
    color 0.25s;
  white-space: nowrap;
  cursor: pointer;
}

.lp-btn i {
  font-size: 0.85em;
  transition: transform 0.25s var(--lp-ease);
}

.lp-btn:hover i.fa-arrow-right {
  transform: translateX(3px);
}

.lp-btn--primary {
  background: var(--primary-color);
  color: var(--surface-color);
  box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--primary-color) 70%, transparent);
}

.lp-btn--primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 14px 28px -10px color-mix(in srgb, var(--primary-color) 75%, transparent);
}

.lp-btn--ghost {
  background: var(--surface-color);
  border-color: var(--border-color);
  color: var(--text-color);
}

.lp-btn--ghost:hover {
  border-color: var(--secondary-color);
  background: var(--hover-light-color);
}

.lp-btn--inverse {
  background: var(--surface-color);
  color: var(--primary-color);
}

.lp-btn--inverse:hover {
  transform: translateY(-2px);
  box-shadow: 0 14px 30px -10px color-mix(in srgb, var(--text-color) 35%, transparent);
}

.lp-btn--inverse-ghost {
  color: var(--surface-color);
  border-color: color-mix(in srgb, var(--surface-color) 45%, transparent);
}

.lp-btn--inverse-ghost:hover {
  background: color-mix(in srgb, var(--surface-color) 12%, transparent);
}

.lp-btn--lg {
  padding: 15px 26px;
  font-size: 16px;
}

.lp-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--primary-color);
  margin: 0 0 16px;
}

.lp-eyebrow--pill {
  padding: 7px 14px 7px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-color) 75%, transparent);
  border: 1px solid var(--border-color);
  backdrop-filter: blur(8px);
  font-size: 12px;
  letter-spacing: 0.12em;
}

.lp-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c, var(--accent-color));
  flex-shrink: 0;
}

.lp-eyebrow--pill .lp-dot {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent-color) 18%, transparent);
}

.lp-dot--pulse {
  background: var(--secondary-color);
  animation: lp-pulse 1.8s ease-in-out infinite;
}

@keyframes lp-pulse {
  50% {
    opacity: 0.35;
  }
}

.lp-h2 {
  font-size: clamp(34px, 4.6vw, 56px);
  line-height: 1.04;
  font-weight: 800;
  letter-spacing: -0.035em;
  color: var(--text-color);
  margin: 0 auto 18px;
  text-wrap: balance;
}

.lp-h2--left {
  margin-left: 0;
}

.lp-lead {
  font-size: 18px;
  line-height: 1.6;
  color: var(--text-color-light);
  max-width: 580px;
  margin: 0 auto;
}

.lp-lead--left {
  margin-left: 0;
}

.lp-muted {
  color: var(--text-color-light);
}

.lp-code {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  color: var(--primary-color);
  background: var(--primary-color-light);
}

.lp-code--lg {
  font-size: 12px;
  padding: 4px 8px;
}

.lp-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  color: var(--secondary-color);
  background: var(--secondary-color-light);
  white-space: nowrap;
}

.lp-chip--outline {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-color-light);
}

.lp-chip--success {
  color: var(--success-color);
  background: color-mix(in srgb, var(--success-color) 12%, var(--surface-color));
}

.lp-chip--error {
  color: var(--error-color);
  background: color-mix(in srgb, var(--error-color) 12%, var(--surface-color));
}

.lp-tag {
  display: inline-block;
  font-size: 10px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 11%, var(--surface-color));
}

.lp-section {
  padding: 120px 0;
}

.lp-section--tight {
  padding: 60px 0;
}

.lp-section__head {
  text-align: center;
  margin-bottom: 56px;
}

@media (max-width: 600px) {
  .lp-container {
    padding-inline: 16px;
  }

  .lp-section {
    padding: 80px 0;
  }

  .lp-section--tight {
    padding: 40px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lp-dot--pulse {
    animation: none;
  }
}
</style>

<style scoped>
.lp-hero {
  position: relative;
  padding: 88px 0 40px;
  isolation: isolate;
}

.lp-hero__glow {
  position: absolute;
  inset: -200px 0 auto;
  height: 900px;
  z-index: -1;
  background:
    radial-gradient(40% 45% at 22% 30%, color-mix(in srgb, var(--primary-color) 16%, transparent), transparent 70%),
    radial-gradient(35% 40% at 80% 24%, color-mix(in srgb, var(--accent-color) 14%, transparent), transparent 70%),
    radial-gradient(50% 40% at 50% 85%, color-mix(in srgb, var(--primary-color-light) 70%, transparent), transparent 70%);
  filter: blur(10px);
}

.lp-hero__grid {
  position: absolute;
  inset: 0 0 auto;
  height: 760px;
  z-index: -1;
  background-image:
    linear-gradient(var(--border-color) 1px, transparent 1px),
    linear-gradient(90deg, var(--border-color) 1px, transparent 1px);
  background-size: 56px 56px;
  opacity: 0.45;
  mask-image: radial-gradient(60% 60% at 50% 30%, #000 20%, transparent 75%);
}

.lp-hero__content {
  position: relative;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.lp-hero__title {
  font-size: clamp(46px, 8vw, 100px);
  line-height: 0.98;
  font-weight: 800;
  letter-spacing: -0.05em;
  color: var(--text-color);
  margin: 8px 0 26px;
}

.lp-mark {
  position: relative;
  display: inline-block;
  background: linear-gradient(100deg, var(--primary-color), var(--accent-color));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  padding-right: 0.04em;
}

.lp-mark::after {
  content: '';
  position: absolute;
  left: -2%;
  right: -2%;
  bottom: 0.06em;
  height: 0.16em;
  border-radius: 999px;
  background: linear-gradient(100deg, var(--primary-color), var(--accent-color));
  opacity: 0.22;
  transform-origin: left;
  animation: lp-underline 1.1s 0.5s var(--lp-ease) both;
  z-index: -1;
}

@keyframes lp-underline {
  from {
    transform: scaleX(0);
  }
}

.lp-hero__lead {
  max-width: 580px;
  font-size: 19px;
  line-height: 1.6;
  color: var(--text-color-light);
  margin: 0 0 36px;
}

.lp-hero__actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}

.lp-hero__note {
  margin: 20px 0 0;
  font-size: 13px;
  color: var(--text-color-light);
  display: flex;
  align-items: center;
  gap: 6px;
}

.lp-hero__title[data-reveal] {
  transition-delay: 0.12s;
}

.lp-hero__lead[data-reveal] {
  transition-delay: 0.2s;
}

.lp-hero__actions[data-reveal] {
  transition-delay: 0.28s;
}

.lp-float {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  box-shadow: var(--lp-shadow);
  font-size: 13px;
  text-align: left;
  animation: lp-float 7s ease-in-out infinite;
}

.lp-float strong {
  display: block;
  font-weight: 700;
  color: var(--text-color);
}

.lp-float small {
  display: block;
  color: var(--text-color-light);
  font-size: 11px;
  margin-top: 2px;
}

.lp-float__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  color: var(--primary-color);
  background: var(--primary-color-light);
}

.lp-float__icon--accent {
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 13%, var(--surface-color));
}

.lp-float--date {
  top: 0;
  left: 2%;
  flex-direction: column;
  gap: 0;
  padding: 12px 20px;
  rotate: -6deg;
}

.lp-float__weekday {
  font-size: 11px;
  color: var(--text-color-light);
  font-weight: 600;
}

.lp-float__day {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--primary-color);
}

.lp-float__month {
  font-size: 11px;
  color: var(--text-color-light);
}

.lp-float--module {
  top: 190px;
  left: -1%;
  rotate: 4deg;
  animation-delay: -2s;
}

.lp-float--goals {
  top: 10px;
  right: 1%;
  rotate: 5deg;
  animation-delay: -4s;
}

.lp-float--time {
  top: 210px;
  right: 4%;
  rotate: -5deg;
  animation-delay: -1s;
  color: var(--accent-color);
  gap: 8px;
}

.lp-float--time strong {
  color: var(--accent-color);
  font-size: 15px;
}

@keyframes lp-float {

  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-10px);
  }
}

.lp-flow-wrap {
  margin-top: 88px;
}

.lp-steps {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
}

.lp-step {
  position: relative;
  padding: 28px;
  border-radius: var(--lp-radius);
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  box-shadow: var(--lp-shadow);
  overflow: hidden;
}

.lp-step__num {
  position: absolute;
  top: 10px;
  right: 18px;
  font-size: 72px;
  font-weight: 800;
  letter-spacing: -0.06em;
  line-height: 1;
  color: transparent;
  -webkit-text-stroke: 1.5px var(--border-color);
}

.lp-step__icon {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  font-size: 17px;
  color: var(--surface-color);
  background: linear-gradient(135deg, var(--primary-color), var(--accent-color));
  margin-bottom: 40px;
  box-shadow: 0 10px 22px -10px color-mix(in srgb, var(--accent-color) 70%, transparent);
}

.lp-step h3 {
  font-size: 18px;
  font-weight: 750;
  letter-spacing: -0.02em;
  margin: 0 0 8px;
}

.lp-step p {
  color: var(--text-color-light);
  font-size: 14px;
  line-height: 1.55;
  margin: 0;
}

@media (max-width: 1180px) {
  .lp-float {
    display: none;
  }
}

@media (max-width: 1024px) {
  .lp-steps {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .lp-hero {
    padding-top: 56px;
  }

  .lp-hero__lead {
    font-size: 17px;
  }

  .lp-hero__actions {
    width: 100%;
    flex-direction: column;
  }

  .lp-flow-wrap {
    margin-top: 56px;
  }

  .lp-steps {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {

  .lp-float,
  .lp-mark::after {
    animation: none;
  }
}
</style>

<style scoped>
.lp-bento {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 20px;
}

.lp-bento__a {
  grid-column: span 7;
}

.lp-bento__b {
  grid-column: span 5;
}

.lp-bento__c {
  grid-column: span 7;
}

.lp-bento__d {
  grid-column: span 5;
}

.lp-bento> :nth-child(even) {
  transition-delay: 0.08s;
}

.lp-card {
  position: relative;
  min-width: 0;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  border-radius: var(--lp-radius);
  padding: 30px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition:
    box-shadow 0.35s var(--lp-ease),
    border-color 0.35s,
    opacity 0.8s var(--lp-ease),
    transform 0.8s var(--lp-ease);
}

.lp-card:hover {
  box-shadow: var(--lp-shadow);
  border-color: color-mix(in srgb, var(--primary-color) 30%, var(--border-color));
}

.lp-card h3 {
  font-size: 21px;
  font-weight: 750;
  letter-spacing: -0.02em;
  margin: 0 0 8px;
  color: var(--text-color);
}

.lp-card>p {
  font-size: 15px;
  line-height: 1.55;
  color: var(--text-color-light);
  margin: 0 0 26px;
  max-width: 460px;
}

.lp-card__icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  margin-bottom: 20px;
  color: var(--primary-color);
  background: var(--primary-color-light);
  font-size: 16px;
}

.lp-card__icon--accent {
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 13%, var(--surface-color));
}

.lp-card__icon--success {
  color: var(--success-color);
  background: color-mix(in srgb, var(--success-color) 12%, var(--surface-color));
}

.lp-mini {
  margin-top: auto;
  border: 1px solid var(--border-color);
  border-radius: 14px;
  padding: 6px;
  background: var(--background-color);
}

.lp-mini__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-color-light);
  padding: 8px 10px 10px;
}

.lp-mini__add {
  color: var(--primary-color);
  display: inline-flex;
  gap: 5px;
  align-items: center;
}

.lp-mini__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--surface-color);
  font-size: 12.5px;
  font-weight: 600;
  margin-top: 4px;
  border: 1px solid transparent;
}

.lp-mini__row.is-hover {
  border-color: color-mix(in srgb, var(--primary-color) 35%, transparent);
  box-shadow: var(--lp-shadow-sm);
}

.lp-mini__icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: var(--secondary-color);
  background: var(--secondary-color-light);
  font-size: 15px;
}

.lp-mini__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lp-mini__arrow {
  font-size: 10px;
  color: var(--text-color-light);
}

.lp-form {
  margin-top: auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 14px;
  border-radius: 14px;
  background: var(--background-color);
  border: 1px solid var(--border-color);
}

.lp-form__field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
}

.lp-form__field--wide {
  grid-column: span 2;
}

.lp-form__field span {
  font-size: 10px;
  font-weight: 600;
  color: var(--primary-color);
}

.lp-form__field strong {
  font-size: 13px;
  font-weight: 600;
}

.lp-form__note {
  grid-column: span 2;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-color-light);
}

.lp-goals {
  margin-top: auto;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--background-color);
  border: 1px solid var(--border-color);
}

.lp-goals__head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  padding-bottom: 8px;
}

.lp-goals__head span {
  color: var(--text-color-light);
  font-size: 12px;
}

.lp-goals__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--border-color);
  font-size: 13px;
  font-weight: 500;
  color: var(--text-color-light);
}

.lp-goals__num {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12px;
  border: 1px solid var(--border-color);
  background: var(--surface-color);
}

.lp-statlist {
  margin-top: auto;
  display: grid;
  gap: 8px;
}

.lp-statlist__item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--background-color);
  border: 1px solid var(--border-color);
}

.lp-statlist__icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--surface-color);
  color: var(--primary-color);
}

.lp-statlist__item strong {
  display: block;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.1;
}

.lp-statlist__item small {
  font-size: 12px;
  color: var(--text-color-light);
}

@media (max-width: 1024px) {

  .lp-bento__a,
  .lp-bento__b,
  .lp-bento__c,
  .lp-bento__d {
    grid-column: span 12;
  }
}

@media (max-width: 600px) {
  .lp-card {
    padding: 22px;
  }

  .lp-mini__row {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .lp-mini__row .lp-chip {
    display: none;
  }
}
</style>

<style scoped>
.lp-split {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 72px;
  align-items: center;
}

.lp-split--reverse {
  grid-template-columns: 1fr 1.25fr;
}

.lp-split__visual {
  min-width: 0;
}

.lp-panel {
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  border-radius: var(--lp-radius);
  box-shadow: var(--lp-shadow-lg);
  padding: 20px;
}

.lp-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.lp-panel__title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.lp-panel__title strong {
  font-size: 15px;
  font-weight: 700;
}

.lp-panel__date {
  margin: -6px 0 16px;
  font-size: 13px;
  color: var(--text-color-light);
}

.lp-weeknav {
  display: flex;
  align-items: center;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  font-size: 12px;
}

.lp-weeknav>span {
  padding: 6px 10px;
  color: var(--text-color-light);
  font-size: 10px;
}

.lp-weeknav strong {
  padding: 6px 10px;
  border-inline: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  gap: 6px;
}

.lp-weeknav em {
  font-style: normal;
  font-weight: 500;
  color: var(--text-color-light);
}

.lp-outline {
  border: 1px solid var(--border-color);
  border-radius: 14px;
  overflow: hidden;
  font-size: 12px;
}

.lp-outline__row {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) 90px 90px;
  align-items: center;
  border-top: 1px solid var(--border-color);
}

.lp-outline__row>* {
  padding: 8px 10px;
}

.lp-outline__row--head {
  border-top: 0;
  background: var(--background-color);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-color-light);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.lp-outline__group {
  padding: 8px 12px;
  border-top: 1px solid var(--border-color);
  background: color-mix(in srgb, var(--background-color) 70%, var(--surface-color));
  font-weight: 700;
}

.lp-outline__num {
  text-align: center;
  font-weight: 700;
  color: var(--text-color-light);
}

.lp-outline__date {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  color: var(--text-color-light);
}

.lp-outline__date .lp-dot {
  width: 6px;
  height: 6px;
  background: var(--secondary-color);
}

.lp-topic {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 4px 0;
  padding: 8px 10px !important;
  border-radius: 10px;
  border: 1px dashed var(--border-color);
  background: var(--surface-color);
}

.lp-topic>i:first-child {
  color: var(--text-color-light);
  font-size: 10px;
}

.lp-topic strong {
  display: block;
  font-weight: 650;
}

.lp-topic small {
  color: var(--text-color-light);
  font-size: 10.5px;
}

.lp-topic.is-dragging {
  border-style: solid;
  border-color: color-mix(in srgb, var(--primary-color) 45%, transparent);
  background: var(--primary-color-light);
  box-shadow: var(--lp-shadow-lg);
  animation: lp-nudge 3.4s var(--lp-ease) infinite;
  z-index: 1;
}

.lp-topic__cursor {
  position: absolute;
  right: 14px;
  bottom: -8px;
  font-size: 15px;
  color: var(--text-color);
  filter: drop-shadow(0 2px 2px var(--border-color));
}

@keyframes lp-nudge {

  0%,
  15%,
  85%,
  100% {
    transform: none;
  }

  45%,
  60% {
    transform: translate(8px, -8px) rotate(-1.5deg);
  }
}

.lp-checks {
  list-style: none;
  padding: 0;
  margin: 32px 0 0;
  display: grid;
  gap: 4px;
}

.lp-checks li {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
  border-bottom: 1px solid var(--border-color);
  font-weight: 600;
  font-size: 15px;
}

.lp-checks li:last-child {
  border-bottom: 0;
}

.lp-checks span {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--primary-color);
  background: var(--primary-color-light);
  font-size: 13px;
}

@media (max-width: 1024px) {

  .lp-split,
  .lp-split--reverse {
    grid-template-columns: 1fr;
    gap: 40px;
  }
}

@media (max-width: 860px) {
  .lp-outline__row {
    grid-template-columns: 66px minmax(0, 1fr) 80px;
  }

  .lp-outline__row> :nth-child(4) {
    display: none;
  }
}

@media (max-width: 600px) {
  .lp-outline__date {
    font-size: 11px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lp-topic.is-dragging {
    animation: none;
  }
}
</style>

<style scoped>
.lp-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 32px;
}

.lp-stats div {
  padding: 18px;
  border-radius: 14px;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
}

.lp-stats strong {
  display: block;
  font-size: 15px;
  margin-bottom: 4px;
}

.lp-stats span {
  font-size: 13px;
  color: var(--text-color-light);
}

.lp-budget {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-color-light);
}

.lp-budget strong {
  color: var(--text-color);
}

.lp-budget__bar {
  width: 90px;
  height: 6px;
  border-radius: 99px;
  background: var(--border-color);
  overflow: hidden;
}

.lp-budget__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--primary-color), var(--accent-color));
}

.lp-daystats {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border-color);
}

.lp-daystats>div {
  display: flex;
  align-items: center;
  gap: 10px;
}

.lp-daystats span {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: var(--background-color);
  color: var(--text-color-light);
  font-size: 14px;
}

.lp-daystats p {
  margin: 0;
  font-size: 12px;
  color: var(--text-color-light);
  font-weight: 500;
}

.lp-daystats strong {
  display: block;
  font-size: 14px;
  color: var(--text-color);
}

.lp-lessons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.lp-block {
  position: relative;
  padding: 12px 13px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--c) 9%, var(--surface-color));
  border: 1px solid color-mix(in srgb, var(--c) 22%, transparent);
  border-left: 4px solid var(--c);
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  transition:
    transform 0.25s var(--lp-ease),
    box-shadow 0.25s;
}

.lp-block:hover {
  transform: translateY(-2px);
  box-shadow: var(--lp-shadow);
}

.lp-block__meta {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--c);
  margin-bottom: 4px;
}

.lp-block__meta>span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.lp-block__meta>span:last-child {
  color: var(--text-color-light);
}

.lp-block__meta .lp-dot {
  width: 6px;
  height: 6px;
}

.lp-block strong {
  font-size: 13px;
  font-weight: 650;
  color: var(--text-color);
}

.lp-block small {
  font-size: 11.5px;
  color: var(--text-color-light);
  line-height: 1.4;
}

@media (max-width: 600px) {

  .lp-lessons,
  .lp-stats {
    grid-template-columns: 1fr;
  }
}
</style>

<style scoped>
.lp-change {
  position: relative;
  padding-bottom: 80px;
  background:
    radial-gradient(60% 60% at 50% 0%, color-mix(in srgb, var(--primary-color-light) 70%, transparent), transparent 70%),
    linear-gradient(180deg, transparent, color-mix(in srgb, var(--secondary-color-light) 60%, transparent) 40%, transparent);
}

.lp-change .lp-section__head {
  margin-bottom: 36px;
}

.lp-switch {
  --w: 150px;
  position: relative;
  display: flex;
  width: max-content;
  margin: 0 auto 28px;
  padding: 5px;
  border-radius: 999px;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  box-shadow: var(--lp-shadow-sm);
}

.lp-switch button {
  position: relative;
  z-index: 1;
  border: 0;
  background: transparent;
  padding: 10px 14px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-color-light);
  cursor: pointer;
  width: var(--w);
  transition: color 0.3s;
}

.lp-switch button.is-active {
  color: var(--surface-color);
}

.lp-switch__thumb {
  position: absolute;
  top: 5px;
  left: 5px;
  width: var(--w);
  height: calc(100% - 10px);
  border-radius: 999px;
  background: var(--primary-color);
  transition: transform 0.45s var(--lp-ease);
}

.lp-schedule {
  max-width: 860px;
  margin: 0 auto;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  border-radius: var(--lp-radius);
  box-shadow: var(--lp-shadow-lg);
  padding: 20px;
}

.lp-schedule__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.lp-table {
  border: 1px solid var(--border-color);
  border-radius: 14px;
}

.lp-table__row {
  display: grid;
  grid-template-columns: 130px 190px minmax(0, 1.3fr) 0.9fr 0.8fr;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  font-size: 12.5px;
  border-top: 1px solid var(--border-color);
  background: var(--surface-color);
}

.lp-table__row:last-child {
  border-radius: 0 0 14px 14px;
}

.lp-table__row--head {
  border-top: 0;
  border-radius: 14px 14px 0 0;
  background: var(--background-color);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-color-light);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.lp-table__row strong {
  display: block;
  font-weight: 650;
}

.lp-table__row strong em {
  font-style: normal;
  font-weight: 500;
  font-size: 11px;
  color: var(--text-color-light);
  margin-left: 4px;
}

.lp-table__row small {
  color: var(--text-color-light);
  font-size: 11px;
}

.lp-min {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  color: var(--primary-color);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.lp-segs {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
}

.lp-seg {
  display: inline-flex;
  align-items: flex-start;
  gap: 6px;
  max-width: 100%;
  padding: 3px 8px;
  border-radius: 8px;
  font-size: 11px;
  color: var(--text-color-light);
  background: color-mix(in srgb, var(--c) 8%, var(--surface-color));
  border: 1px solid color-mix(in srgb, var(--c) 25%, transparent);
}

.lp-seg .lp-dot {
  width: 6px;
  height: 6px;
  margin-top: 5px;
}

.lp-seg b {
  display: block;
  font-weight: 600;
  color: var(--text-color);
  overflow-wrap: anywhere;
}

.lp-grip {
  font-size: 10px;
  color: var(--border-color);
}

.lp-table__row.is-focus {
  position: relative;
  background: color-mix(in srgb, var(--primary-color-light) 55%, var(--surface-color));
  box-shadow: inset 3px 0 0 var(--primary-color);
}

.lp-table__row.is-focus .lp-grip {
  color: var(--primary-color);
}

.lp-table__row.is-over {
  background: color-mix(in srgb, var(--error-color) 7%, var(--surface-color));
  box-shadow: inset 3px 0 0 var(--error-color);
}

.lp-table__row.is-over .lp-min {
  color: var(--error-color);
}

.lp-stack {
  display: grid;
}

.lp-stack>* {
  grid-area: 1 / 1;
  align-self: start;
}

.lp-stack--end {
  justify-items: end;
}

.lp-stack .is-hidden {
  visibility: hidden;
  pointer-events: none;
}

.lp-list-move,
.lp-list-enter-active {
  transition: all 0.55s var(--lp-ease);
}

.lp-list-enter-from {
  opacity: 0;
  transform: translateX(-20px);
}

.lp-list-leave-active {
  display: none;
}

.lp-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 36px;
}

.lp-pills span {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--surface-color);
  border: 1px solid var(--border-color);
  font-size: 14px;
  font-weight: 600;
}

.lp-pills i {
  color: var(--accent-color);
}

@media (max-width: 860px) {
  .lp-table__row {
    grid-template-columns: 120px 180px minmax(0, 1fr);
  }

  .hide-md {
    display: none;
  }
}

@media (max-width: 600px) {
  .lp-switch {
    --w: 104px;
  }

  .lp-switch button {
    padding-inline: 6px;
    font-size: 12.5px;
  }

  .lp-schedule {
    padding: 14px;
  }

  .lp-table__row {
    grid-template-columns: 112px minmax(0, 1fr);
    padding-inline: 12px;
  }

  .hide-sm {
    display: none;
  }
}
</style>

<style scoped>
.lp-cta-wrap {
  padding-top: 40px;
  padding-bottom: 100px;
}

.lp-cta {
  position: relative;
  overflow: hidden;
  border-radius: 32px;
  padding: 96px 32px;
  text-align: center;
  color: var(--surface-color);
  background:
    radial-gradient(60% 80% at 85% 10%, color-mix(in srgb, var(--accent-color) 75%, transparent), transparent 70%),
    linear-gradient(135deg, var(--primary-color), color-mix(in srgb, var(--primary-color) 70%, var(--accent-color)));
  isolation: isolate;
}

.lp-cta h2 {
  font-size: clamp(34px, 5vw, 60px);
  line-height: 1.04;
  font-weight: 800;
  letter-spacing: -0.04em;
  margin: 0 0 20px;
  color: var(--surface-color);
}

.lp-cta h2 span {
  opacity: 0.6;
}

.lp-cta p {
  font-size: 18px;
  opacity: 0.85;
  margin: 0 auto 36px;
  max-width: 560px;
}

.lp-cta__actions {
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
}

.lp-cta__deco {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
}

.lp-cta__deco span {
  position: absolute;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, var(--surface-color) 22%, transparent);
  background: color-mix(in srgb, var(--surface-color) 6%, transparent);
}

.lp-cta__deco span:nth-child(1) {
  width: 130px;
  height: 90px;
  left: 4%;
  top: 14%;
  rotate: -8deg;
}

.lp-cta__deco span:nth-child(2) {
  width: 90px;
  height: 120px;
  left: 9%;
  bottom: -30px;
  rotate: 6deg;
}

.lp-cta__deco span:nth-child(3) {
  width: 150px;
  height: 100px;
  right: 5%;
  bottom: 14%;
  rotate: 7deg;
}

.lp-cta__deco span:nth-child(4) {
  width: 80px;
  height: 80px;
  right: 14%;
  top: -24px;
  rotate: -10deg;
}

@media (max-width: 600px) {
  .lp-cta {
    padding: 64px 22px;
    border-radius: 24px;
  }
}
</style>
