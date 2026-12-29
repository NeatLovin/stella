import { differenceInCalendarDays, intervalToDuration } from 'date-fns'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useSettings } from '../context'
import { Page } from '../components/Page'
import { PhotoWall } from '../components/PhotoWall'
import { AdventCard, CouponsTile } from '../components/Advent'
import { BinaryStar } from '../components/BinaryStar'
import { DedicationInbox, DedicationsTile } from '../components/Dedications'
import { Games } from '../components/Games'
import { MilestoneCelebration } from '../components/MilestoneCelebration'
import { Corners, Featured, GardenTile, MilestoneToday, ReasonOfTheDay, Tile } from '../components/NousHub'
import { NotebookTile } from '../components/Notebook'
import { SettingsButton } from '../components/Settings'
import { DecemberTile, YearEndCard } from '../components/YearEnd'
import { DESKTOP, useMediaQuery } from '../hooks/useMediaQuery'
import { formatLong, parse, toISO } from '../lib/dates'
import { isDecember } from '../lib/advent'
import { isGardenOpen } from '../lib/flowers'
import { milestoneOn, nextMilestone } from '../lib/milestones'
import { EASE_OUT, rise, stagger } from '../lib/motion'

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

export function Home() {
  const { her_name, his_name, couple_start, advent_live } = useSettings()
  const desktop = useMediaQuery(DESKTOP)
  const [now, setNow] = useState(() => new Date())
  const [party, setParty] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const start = parse(couple_start)
  const d = intervalToDuration({ start, end: now })
  const years = d.years ?? 0
  const months = d.months ?? 0
  const days = d.days ?? 0
  const dayNumber = differenceInCalendarDays(now, start) + 1
  const today = toISO(now)
  const todayMilestone = useMemo(() => milestoneOn(couple_start, today), [couple_start, today])
  const upcoming = useMemo(() => nextMilestone(couple_start, today), [couple_start, today])

  const rows = [
    years > 0 && { n: years, unit: plural(years, 'an', 'ans') },
    (years > 0 || months > 0) && { n: months, unit: 'mois' },
    { n: days, unit: plural(days, 'jour', 'jours') },
    { n: d.hours ?? 0, unit: plural(d.hours ?? 0, 'heure', 'heures') },
    { n: d.minutes ?? 0, unit: plural(d.minutes ?? 0, 'minute', 'minutes') },
    { n: d.seconds ?? 0, unit: plural(d.seconds ?? 0, 'seconde', 'secondes'), live: true },
  ].filter(Boolean) as { n: number; unit: string; live?: boolean }[]

  return (
    <Page wide>
      <motion.section
        className="relative flex min-h-[calc(100dvh-var(--tabbar-h)-6rem)] flex-col justify-center md:min-h-[70dvh] lg:grid lg:min-h-[calc(100dvh-var(--tabbar-h)-9rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16 xl:gap-24"
        variants={stagger(0.1, 0.1)}
        initial="hidden"
        animate="show"
      >
        <motion.div className="flex flex-col" variants={stagger(0.09)}>
          <motion.div variants={rise} className="relative lg:static">
            {/* téléphone : à côté du titre ; ordinateur : en haut à droite de la page */}
            <SettingsButton className="absolute -top-1 -right-2 z-10 lg:top-0 lg:right-0" />
            <h1 className="font-display glow-text pr-10 text-[clamp(3.1rem,13.5vw,4.75rem)] leading-[0.95] font-medium tracking-tight lg:text-[clamp(4.5rem,6.2vw,6.5rem)]">
              {her_name}
              <span className="block pl-10 text-glow italic">&amp; {his_name}</span>
            </h1>
          </motion.div>
          <motion.p variants={rise} className="mt-5 text-mist">
            Ensemble depuis le {formatLong(couple_start)}
          </motion.p>

          <motion.div variants={rise} className="mt-10 flex items-stretch gap-3">
            <div
              aria-label="Temps passé ensemble"
              className="relative isolate grid shrink-0 grid-cols-[auto_auto] content-start items-baseline gap-x-4 gap-y-1"
            >
              {/* L'étoile binaire : nos deux étoiles en orbite autour du compteur */}
              <BinaryStar className="absolute -top-8 -left-4 -z-10 h-[calc(100%+4rem)] w-[calc(100%+3rem)] lg:-inset-x-12 lg:-inset-y-10 lg:h-[calc(100%+5rem)] lg:w-[calc(100%+6rem)]" />
              {rows.map(({ n, unit, live }, i) => (
                <div key={i} className="contents">
                  <span
                    className={`font-display text-right text-[clamp(3.6rem,16.5vw,5rem)] lg:text-[clamp(4.25rem,5vw,5.75rem)] leading-none font-medium tabular-nums lining-nums ${live ? 'text-glow' : ''}`}
                  >
                    <Rolling n={n} />
                  </span>
                  <span className="font-display text-[clamp(1.35rem,6vw,1.7rem)] lg:text-[1.9rem] text-mist italic">{unit}</span>
                </div>
              ))}
            </div>
            {!desktop && (
              <div className="relative min-h-64 min-w-0 flex-1 md:max-w-64">
                <PhotoWall />
              </div>
            )}
          </motion.div>

          <motion.p variants={rise} className="mt-12 flex items-center gap-2 text-sm text-mist">
            <span className="text-gold">✦</span>
            <span>
              {dayNumber}
              <sup>e</sup> jour ensemble
            </span>
          </motion.p>
          {!todayMilestone && upcoming && upcoming.inDays <= 14 && (
            <motion.p variants={rise} className="mt-2 text-sm text-mist/80">
              {upcoming.milestone.n} {upcoming.milestone.label} {upcoming.inDays === 1 ? 'demain' : `dans ${upcoming.inDays} jours`}
            </motion.p>
          )}

          {/* Une seule carte, la plus importante du jour (dans cet ordre) */}
          <motion.div variants={rise}>
            <Featured>
              <DedicationInbox />
              {todayMilestone ? <MilestoneToday label={`${todayMilestone.n} ${todayMilestone.label}`} onOpen={() => setParty(true)} /> : null}
              <YearEndCard />
              {advent_live && isDecember(today) ? <AdventCard /> : null}
              <ReasonOfTheDay />
            </Featured>
          </motion.div>

          <motion.div variants={rise}>
            <Corners>
              {isGardenOpen() && <GardenTile />}
              <NotebookTile />
              <Games />
              <DedicationsTile />
              {advent_live && <CouponsTile />}
              {advent_live && <DecemberTile />}
              <Tile to="/fleurs" icon="🌸" label="Fleurs" />
            </Corners>
          </motion.div>
        </motion.div>

        {desktop && (
          <motion.div
            className="relative mx-auto aspect-[1/1] w-full max-w-[36rem]"
            variants={{
              hidden: { opacity: 0, scale: 0.94 },
              show: {
                opacity: 1,
                scale: 1,
                transition: { duration: 0.9, ease: EASE_OUT },
              },
            }}
          >
            <PhotoWall spread />
          </motion.div>
        )}
      </motion.section>
      {todayMilestone && <MilestoneCelebration milestone={todayMilestone} open={party} onClose={() => setParty(false)} />}
    </Page>
  )
}

/** Chiffre qui défile vers le haut quand il change (secondes, minutes…). */
function Rolling({ n }: { n: number }) {
  return (
    <span className="relative inline-flex overflow-hidden align-bottom">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={n}
          className="inline-block"
          initial={{ y: '55%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '-55%', opacity: 0 }}
          transition={{ duration: 0.38, ease: EASE_OUT }}
        >
          {n}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
