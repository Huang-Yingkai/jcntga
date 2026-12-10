export default function AssociationLogo({ prominent = false }) {
  return (
    <img
      src="/jcntga-logo.webp"
      alt="JCNTGA association logo"
      width={prominent ? 104 : 48}
      height={prominent ? 97 : 45}
      className={prominent ? 'mx-auto mb-3 h-auto' : 'mb-2 h-auto rounded-md bg-white p-1'}
    />
  );
}
