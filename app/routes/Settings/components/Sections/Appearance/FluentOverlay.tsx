import { useCallback } from 'react'
import { Switch, SwitchProps } from '@fluentui/react-components'
import { DualScreenVerticalScrollRegular } from '@fluentui/react-icons'
import { useTheme } from '@/contexts/Theme/hooks'
import { KnownI18nNs, useI18n } from '@/i18n'
import Section from '@/routes/Settings/components/Sections/Section'

export default function FluentOverlay () {
  const { t } = useI18n({ ns: KnownI18nNs.SettingsPage, scope: 'Appearance.FluentOverlay' })
  const { data: { fluentOverlay }, updateTheme } = useTheme()
  const handleChange = useCallback<NonNullable<SwitchProps['onChange']>>((_, data) => {
    updateTheme({
      fluentOverlay: data.checked,
    })
  }, [updateTheme])

  return (
    <Section.Item
      icon={<DualScreenVerticalScrollRegular />}
      title={t('Title')}
      subtitle={t('Subtitle')}
    >
      <Switch
        labelPosition="after"
        label={t(fluentOverlay ? 'Enabled' : 'Disabled')}
        checked={fluentOverlay}
        onChange={handleChange}
      />
    </Section.Item>
  )
}
