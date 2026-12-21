import { ComponentType } from 'react'
import { makeStyles } from '@fluentui/react-components'
import BannerVisibilityMenu from '@/routes/Gacha/components/Banner/VisibilityMenu'
import { useClientarea } from '@/routes/Gacha/contexts/Clientarea/hooks'
import { Clientarea } from '@/routes/Gacha/contexts/Clientarea/types'
import AnalysisPersonalization from './Analysis/Personalization'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'row',
    flex: '0 0 auto',
    alignItems: 'center',
  },
})

const PersonalizationComponents: Record<Clientarea, ComponentType | null> = {
  [Clientarea.Overview]: null,
  [Clientarea.Analysis]: AnalysisPersonalization,
  [Clientarea.Chart]: null,
}

export default function Personalization () {
  const styles = useStyles()
  const { active: clientarea } = useClientarea()
  const PersonalizationComponent = PersonalizationComponents[clientarea]

  return (
    <div className={styles.root}>
      {PersonalizationComponent && (
        <PersonalizationComponent />
      )}
      <BannerVisibilityMenu />
    </div>
  )
}
