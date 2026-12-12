import { ScanFace, Upload as UploadIcon } from 'lucide-react';
import { Description, Media, Tip, Upload } from './Controls';
import type { Listing, Slot } from './model';
export function Cost({ title = '暂无法估算费用' }: { title?: string }) {
  return (
    <span className="tb-cost" title={title} aria-label={title}>
      {[0, 1, 2].map((i) => (
        <svg
          key={i}
          aria-hidden
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          {[0, 90, 180, 270].map((angle) => (
            <path
              key={angle}
              transform={'rotate(' + angle + ' 12 12)'}
              d="M12 12C6 12 2 10 2 6a4 4 0 0 1 4-4c4 0 6 4 6 10Z"
            />
          ))}
        </svg>
      ))}
    </span>
  );
}
export function TechniqueCover({ data: d, cover }: { data: Listing; cover: Slot }) {
  const image = d.cover || (cover.kind === 'image' ? cover.presets[0] : '');
  return (
    <div className="tb-cover" data-fill={d.fill}>
      {image ? (
        <>
          {!d.fill && <img className="tb-cover-backdrop" src={image} alt="" />}
          <img src={image} alt="技法缩略图" />
        </>
      ) : cover.presets.length ? (
        <Media kind={cover.kind} value={cover.presets[0]} />
      ) : (
        <ScanFace size={36} aria-hidden="true" />
      )}
    </div>
  );
}

export function ListingForm({
  data: d,
  patch,
  outputs,
  url,
  editing = false,
}: {
  data: Listing;
  patch: (change: Partial<Listing>) => void;
  outputs: Slot[];
  url: (file: File) => string;
  editing?: boolean;
}) {
  const cover = outputs.find((o) => o.id === d.coverOutput) ?? outputs[0];
  return (
    <div className="tb-listing">
      <div>
        <h2>{editing ? '更新技法' : '保存技法'}</h2>
        <p>
          {editing
            ? '更新将同步到技法库和当前画布上关联的技法节点，保留原工作流。'
            : '保存后会在当前画布上创建一个技法节点，并保留原工作流。'}
        </p>
      </div>
      <label>
        技法名称
        <input placeholder="例如，商品摄影生成器" value={d.name} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <Description value={d.description} onChange={(description) => patch({ description })} />
      <section>
        使用费用 <Tip label="如何计算使用费用？" text="费用取决于工作流和模型设置。当前预览暂无法估算费用。" />
        <Cost />
      </section>
      <section>
        缩略图 <Tip label="缩略图有什么用途？" text="选中技法节点时，详情面板会显示这张封面。" />
        <TechniqueCover data={d} cover={cover} />
        <div className="tb-row">
          <div role="radiogroup" aria-label="缩略图适配方式" className="tb-fit">
            {['适应', '填充'].map((v, i) => (
              <button key={v} role="radio" aria-checked={d.fill === !!i} onClick={() => patch({ fill: !!i })}>
                {v}
              </button>
            ))}
          </div>
          <Upload kind="image" label="上传" onFiles={(files) => patch({ cover: url(files[0]) })}>
            <UploadIcon size={14} /> 上传
          </Upload>
        </div>
        {(outputs.length > 1 || d.cover) && (
          <div className="tb-presets">
            {outputs.filter((o) => o.presets.length > 0).map((o) => (
              <button
                key={o.id}
                className="tb-preset"
                aria-label={o.name}
                onClick={() => {
                  patch({ cover: '', coverOutput: o.id });
                }}
              >
                <Media kind={o.kind} value={o.presets[0]} />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
