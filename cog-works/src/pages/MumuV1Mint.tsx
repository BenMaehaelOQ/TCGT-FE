import ScatterMintPanel from '../components/ScatterMintPanel'

export default function MumuV1Mint() {
  return (
    <div style={{ marginTop: 36, minHeight: 'calc(100dvh - 36px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px 16px 28px' }}>
      <div style={{ width: 'min(720px, 100%)', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'center' }}>
        <img src="/images/mumu-hero.gif" alt="" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: '50%', border: '2px solid #3a3d4a' }} />
        <div style={{ width: 'min(420px, 100%)' }}>
          <ScatterMintPanel collectionId="v1" />
        </div>
      </div>
    </div>
  )
}
