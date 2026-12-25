defmodule Backend.Repo.Migrations.CreateMessages do
  use Ecto.Migration

  def change do
    create table(:messages, primary_key: false) do
      add(:id, :binary_id, primary_key: true)
      add(:message, :text)
      add(:time, :utc_datetime)

      add(:convo_id, references(:conversations, type: :binary_id))
      add(:sender_id, references(:users, type: :binary_id))

      # microseconds, so quick messages keep their order
      timestamps(type: :utc_datetime_usec)
    end

    create(index(:messages, [:convo_id, :inserted_at]))
  end
end
