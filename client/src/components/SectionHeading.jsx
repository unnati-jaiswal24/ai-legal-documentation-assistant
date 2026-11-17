export default function SectionHeading({ title, description, centered = true }) {
  return (
    <div className={`mx-auto mb-12 max-w-2xl ${centered ? 'text-center' : ''} sm:mb-14`}>
      <h2 className="font-serif text-3xl leading-tight tracking-[-0.035em] text-[#29332a] dark:text-[#e8ece6] sm:text-4xl md:text-[2.75rem]">
        {title}
      </h2>
      {description && (
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[#747c73] dark:text-[#adb6ab] sm:text-base sm:leading-7">
          {description}
        </p>
      )}
    </div>
  );
}
