import { useCallback, useMemo } from 'react'
import { Toolbar, ToolbarDivider, ToolbarProps, ToolbarRadioButton, ToolbarRadioGroup, ToolbarToggleButton, makeStyles } from '@fluentui/react-components'
import { GridRegular, HistoryRegular, LayoutRowThreeRegular, TagRegular } from '@fluentui/react-icons'
import { KnownI18nNs, useI18n } from '@/i18n'
import { useClassicMutation, useClassicSuspenseQuery, useGridRecordsMutation, useGridRecordsSuspenseQuery, useVersionLabelMutation, useVersionLabelSuspenseQuery } from './hooks'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flex: '0 0 auto',
    padding: 0,
  },
})

enum ToolbarName {
  VersionLabel = 'VersionLabel',
  Records = 'Records',
  Classic = 'Classic',
}

enum ToolbarValue {
  True = 'true',
  Row = 'Row',
  Grid = 'Grid',
}

export default function AnalysisPersonalization () {
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage })

  const { data: useClassic } = useClassicSuspenseQuery()
  const { data: versionLabel } = useVersionLabelSuspenseQuery()
  const { data: useGridRecords } = useGridRecordsSuspenseQuery()

  const { mutate: setUseClassic } = useClassicMutation()
  const { mutate: setVersionLabel } = useVersionLabelMutation()
  const { mutate: setUseGridRecords } = useGridRecordsMutation()

  const checkedValues = useMemo<Record<string, string[]>>(() => ({
    [ToolbarName.VersionLabel]: versionLabel ? [ToolbarValue.True] : [],
    [ToolbarName.Records]: [useGridRecords ? ToolbarValue.Grid : ToolbarValue.Row],
    [ToolbarName.Classic]: useClassic ? [ToolbarValue.True] : [],
  }), [versionLabel, useGridRecords, useClassic])

  const handleChange = useCallback<NonNullable<ToolbarProps['onCheckedValueChange']>>((_, data) => {
    switch (data.name) {
      case ToolbarName.VersionLabel:
        setVersionLabel(data.checkedItems.includes(ToolbarValue.True))
        break
      case ToolbarName.Records:
        setUseGridRecords(data.checkedItems.includes(ToolbarValue.Grid))
        break
      case ToolbarName.Classic:
        setUseClassic(data.checkedItems.includes(ToolbarValue.True))
        break
    }
  }, [setUseClassic, setUseGridRecords, setVersionLabel])

  return (
    <Toolbar
      className={styles.root}
      checkedValues={checkedValues}
      onCheckedValueChange={handleChange}
      size="small"
    >
      {!useClassic && (
        <>
          <ToolbarRadioGroup>
            <ToolbarRadioButton
              name={ToolbarName.Records}
              value={ToolbarValue.Row}
              icon={<LayoutRowThreeRegular />}
            >
              {t('Clientarea.Personalization.Analysis.RowRecords')}
            </ToolbarRadioButton>
            <ToolbarRadioButton
              name={ToolbarName.Records}
              value={ToolbarValue.Grid}
              icon={<GridRegular />}
            >
              {t('Clientarea.Personalization.Analysis.GridRecords')}
            </ToolbarRadioButton>
          </ToolbarRadioGroup>
          <ToolbarDivider />
          <ToolbarToggleButton
            name={ToolbarName.VersionLabel}
            value={ToolbarValue.True}
            icon={<TagRegular />}
            disabled={useGridRecords}
          >
            {t('Clientarea.Personalization.Analysis.VersionLabel')}
          </ToolbarToggleButton>
          <ToolbarDivider />
        </>
      )}
      <ToolbarToggleButton
        name={ToolbarName.Classic}
        value={ToolbarValue.True}
        icon={<HistoryRegular />}
      >
        {t('Clientarea.Personalization.Analysis.Classic')}
      </ToolbarToggleButton>
      <ToolbarDivider />
    </Toolbar>
  )
}
