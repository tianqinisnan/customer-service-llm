export default function Toast({ message }) {
  if (!message) return null;
  return (
    <div className="toast-root" role="status">
      {message}
    </div>
  );
}
