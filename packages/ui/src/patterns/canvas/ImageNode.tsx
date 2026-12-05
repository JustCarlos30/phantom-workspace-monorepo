import { memo, useEffect, useState } from 'react';
import { Input as AriaInput, TextField as AriaTextField } from 'react-aria-components';
import type { MenuEntry } from '../../components/Menu/Menu';
import { CommentPins, ObjectNode, type ObjectNodeProps, type ThreadHandlers } from './ObjectNode';
import { IMAGE_ORIGIN_WORD, OBJECT_NODE_SIZE, type ImageObject } from './objects';
import type { CanvasDetail } from './types';
import * as styles from './ImageNode.css';

export type ImageAction = 'open' | 'copy' | 'download' | 'send-to-owner' | 'go-owner' | 'detach' | 'close' | 'delete';

export interface ImageNodeProps extends Pick<ObjectNodeProps, 'selected' | 'onLink' | 'threadsOpen' | 'onThreadsOpenChange' | 'activeThread' | 'onAsk' | 'defaultAsking'> {
  image: ImageObject;
  detail?: CanvasDetail;
  /** Cambia el «por qué». */
  onWhyChange?: (why: string) => void;
  onAction?: (action: ImageAction) => void;
  onPinPick?: (threadId: string) => void;
  threadHandlers?: ThreadHandlers;
}

/** Caja de una imagen nueva: el ancho de la caja de imagen y el alto que pide su proporción, con tope. */
export function imageNodeSize(image: Pick<ImageObject, 'width' | 'height'>): { width: number; height: number } {
  const { width } = OBJECT_NODE_SIZE.image;
  /* Cabecera (≈ 72) y pie de «por qué» (≈ 56) más la imagen a lo ancho, con márgenes. */
  const chrome = 72 + 56 + 16;
  const media = Math.round(((width - 24) * image.height) / Math.max(image.width, 1));
  return { width, height: Math.min(Math.max(chrome + media, 280), 640) };
}

function menuFor(image: ImageObject): MenuEntry[] {
  return [
    {
      id: 'image',
      items: [
        { id: 'open', label: 'Ver a tamaño real', icon: 'eye' },
        { id: 'copy', label: 'Copiar imagen', icon: 'copy' },
        { id: 'download', label: 'Guardar como…', icon: 'download' },
      ],
    },
    {
      id: 'owner',
      items: image.owner
        ? [
            { id: 'go-owner', label: `Ir a ${image.owner.title}`, icon: 'bot' },
            { id: 'detach', label: 'Soltar de la sesión', icon: 'x' },
          ]
        : [{ id: 'send-to-owner', label: 'Pasar a una sesión…', icon: 'bot' }],
    },
    {
      id: 'end',
      items: [
        { id: 'close', label: 'Cerrar', icon: 'x' },
        { id: 'delete', label: 'Borrar', icon: 'trash', tone: 'danger' },
      ],
    },
  ];
}

/**
 * Una imagen en el lienzo: pegada bajo el cursor, soltada o enlazada. Lleva su «por qué», sus
 * comentarios clavados y, pegada sobre una sesión, el chip de esa sesión: entra en su contexto.
 *
 * @status alpha
 */
export const ImageNode = memo(function ImageNode({ image, detail = 'near', onWhyChange, onAction, onPinPick, threadHandlers, activeThread, ...rest }: ImageNodeProps) {
  const [why, setWhy] = useState(image.why ?? '');
  useEffect(() => setWhy(image.why ?? ''), [image.why]);
  const near = detail === 'near';
  const name = image.source?.split('/').pop() ?? image.alt;
  const origin = `${IMAGE_ORIGIN_WORD[image.origin]} · ${image.width}×${image.height}`;

  return (
    <ObjectNode
      {...rest}
      kind="image"
      icon="image"
      title={name}
      description={image.alt}
      detail={detail}
      state={{ word: origin, reason: image.origin === 'link' ? image.source : undefined }}
      age={image.age}
      owner={image.owner}
      onOwnerPress={() => onAction?.('go-owner')}
      threads={image.threads}
      activeThread={activeThread}
      threadHandlers={threadHandlers}
      menu={menuFor(image)}
      onMenuAction={(id) => onAction?.(id as ImageAction)}
      footer={!near && image.why ? <span className={styles.whyfar}>{image.why}</span> : null}
    >
      <figure className={styles.figure} data-detail={detail}>
        <div className={styles.frame}>
          <img className={styles.img} src={image.src} width={image.width} height={image.height} alt={image.alt} draggable={false} />
          {near ? <CommentPins threads={image.threads} active={activeThread} onPick={onPinPick} /> : null}
        </div>
        {near ? (
          <figcaption className={styles.caption}>
            <AriaTextField className={styles.why} aria-label="Por qué está aquí" value={why} onChange={setWhy} onBlur={() => why !== (image.why ?? '') && onWhyChange?.(why)}>
              <AriaInput className={styles.whyinput} placeholder="¿Por qué está aquí?" />
            </AriaTextField>
          </figcaption>
        ) : null}
      </figure>
    </ObjectNode>
  );
});
