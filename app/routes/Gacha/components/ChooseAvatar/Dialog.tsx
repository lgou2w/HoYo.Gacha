import { MouseEventHandler, forwardRef, useCallback, useImperativeHandle, useState } from 'react'
import { Button, Dialog, DialogBody, DialogContent, DialogProps, DialogSurface, DialogTitle, DialogTrigger, Image, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { CheckmarkCircleRegular, DismissRegular } from '@fluentui/react-icons'
import { useQuery } from '@tanstack/react-query'
import { produce } from 'immer'
import { Account, AccountBusiness } from '@/api/Account'
import MetadataCommands from '@/api/Metadata'
import BusinessImages from '@/assets/images/BusinessImages'
import useWindowResizable from '@/hooks/useWindowResizable'
import { KnownI18nNs, useI18n } from '@/i18n'
import { ItemCategory } from '@/routes/Gacha/api/stats'
import GachaImage from '@/routes/Gacha/components/Image'
import { useUpdateAccountPropertiesMutation } from '@/routes/Gacha/contexts/Account/hooks'
import { useBusiness } from '@/routes/Gacha/contexts/Business/hooks'
import useGlobalNotifier from '@/routes/Root/hooks/useGlobalNotifier'

export interface ChooseAvatarDialogHandle {
  open (owner: Account): void
}

interface ChooseAvatarDialogState {
  owner: Account | null
  open: boolean
}

const useStyles = makeStyles({
  surface: {
    maxWidth: '40rem',
    paddingRight: 0,
  },
  dismiss: {
    paddingRight: tokens.spacingHorizontalXL,
  },
})

const I18nScope = 'ChooseAvatar.Dialog'

const ChooseAvatarDialog = forwardRef<
  ChooseAvatarDialogHandle
>(function ChooseAvatarDialog (_, ref) {
  const styles = useStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const [state, setState] = useState<ChooseAvatarDialogState>({
    owner: null,
    open: false,
  })

  const updateState = useCallback((recipe: (draft: ChooseAvatarDialogState) => void) => {
    setState((prev) => produce(prev, recipe))
  }, [])

  useWindowResizable(!state.open)
  useImperativeHandle(ref, () => ({
    open (owner) {
      updateState((draft) => {
        draft.owner = owner
        draft.open = true
      })
    },
  }), [updateState])

  const handleOpenChange = useCallback<NonNullable<DialogProps['onOpenChange']>>((_, data) => {
    updateState((draft) => {
      draft.open = data.open
    })
  }, [updateState])

  const handleSuccess = useCallback<NonNullable<ChooseAvatarContentProps['onSuccess']>>(() => {
    updateState((draft) => {
      draft.open = false
    })
  }, [updateState])

  return (
    <Dialog open={state.open} modalType="alert" onOpenChange={handleOpenChange}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle
            action={{
              className: styles.dismiss,
              children: (
                <DialogTrigger action="close">
                  <Button appearance="subtle" icon={<DismissRegular />} />
                </DialogTrigger>
              ),
            }}
          >
            {t('Title', {
              identity: state.owner?.properties?.displayName || state.owner?.uid,
            })}
          </DialogTitle>
          <ChooseAvatarContent
            owner={state.owner}
            onSuccess={handleSuccess}
          />
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
})

export default ChooseAvatarDialog

const useContentStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'row',
    height: 'fit-content',
    overflow: 'hidden',
  },
  avatars: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexGrow: 1,
    overflowY: 'auto',
    height: '24rem',
    minHeight: 0,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    boxShadow: tokens.shadow2,
  },
  avatarWrapper: {
    minWidth: 'unset',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
  },
  avatar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '4rem',
    height: '4rem',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground6,
    border: `${tokens.strokeWidthThickest} solid ${tokens.colorNeutralStroke1}`,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    aspectRatio: 1,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground6,
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    width: '10rem',
  },
  preview: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXL,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  previewAvatar: {
    width: '7.5rem',
    height: '7.5rem',
  },
  previewAvatarName: {
    maxWidth: '80%',
  },
})

interface ChooseAvatarContentProps {
  owner: Account | null
  onSuccess?: (newAvatarId: string) => void
}

function ChooseAvatarContent (props: ChooseAvatarContentProps) {
  const { owner, onSuccess } = props
  const styles = useContentStyles()
  const { t } = useI18n({ ns: KnownI18nNs.GachaPage, scope: I18nScope })
  const business = useBusiness()

  const [activeAvatar, setActiveAvatar] = useState(owner?.properties?.avatarId)
  const avilableAvatarsQuery = useQuery({
    enabled: !!owner,
    staleTime: 60 * 1000, // 60s
    queryKey: ['ChooseAvatar', 'AvilableAvatars', AccountBusiness[business.value]],
    queryFn: async function avilableAvatarsQueryFn () {
      const avatars = await MetadataCommands.items({
        business: business.value,
        category: ItemCategory.Character,
      })

      // Desc
      avatars?.sort((a, b) => b - a)
      return avatars
    },
  })

  const handleAvatarChange = useCallback<MouseEventHandler<HTMLButtonElement>>((evt) => {
    const value = evt.currentTarget.value as string | undefined
    if (value) {
      setActiveAvatar(value)
    }
  }, [])

  const { success: successNotify } = useGlobalNotifier()
  const updateAccountPropertiesMutation = useUpdateAccountPropertiesMutation()
  const handleConfirm = useCallback<MouseEventHandler>(async () => {
    if (!owner || !activeAvatar) {
      return
    }

    const properties = Object.assign({}, owner.properties)
    await updateAccountPropertiesMutation.mutateAsync({
      business: business.value,
      uid: owner.uid,
      properties: produce(properties, (draft) => {
        draft.avatarId = activeAvatar
      }),
    })

    onSuccess?.(activeAvatar)
    successNotify(t('Success'))
  }, [owner, activeAvatar, updateAccountPropertiesMutation, business.value, onSuccess, successNotify, t])

  return (
    <DialogContent className={styles.root}>
      <div className={styles.avatars}>
        {avilableAvatarsQuery.data?.map((avatar) => (
          <Button
            className={styles.avatarWrapper}
            key={avatar}
            value={avatar}
            onClick={handleAvatarChange}
            appearance={String(avatar) === activeAvatar ? 'primary' : 'subtle'}
          >
            <div className={styles.avatar}>
              <GachaImage
                className={styles.avatarImage}
                keyof={business.keyof}
                itemId={avatar}
                itemCategory={ItemCategory.Character}
              />
            </div>
          </Button>
        ))}
      </div>
      <div className={styles.actions}>
        <div className={styles.preview}>
          <div className={mergeClasses(styles.avatar, styles.previewAvatar)}>
            {activeAvatar
              ? (
                  <GachaImage
                    className={styles.avatarImage}
                    keyof={business.keyof}
                    itemId={Number(activeAvatar)}
                    itemCategory={ItemCategory.Character}
                  />
                )
              : (
                  <Image src={BusinessImages[business.keyof].Icon} />
                )}
          </div>
          <div className={styles.previewAvatarName}>
            {owner?.properties?.displayName}
          </div>
        </div>
        <div>
          <Button
            onClick={handleConfirm}
            disabled={!activeAvatar || updateAccountPropertiesMutation.isPending}
            icon={<CheckmarkCircleRegular />}
            appearance="primary"
            size="large"
          >
            {t('Confirm')}
          </Button>
        </div>
      </div>
    </DialogContent>
  )
}
