-- Model usage per GMT day and model. No text of a call and no client data. cost_eur is what counts
-- against the monthly limit; the token columns add up only what the provider reported.
create table llm_usage (
  day date not null,
  model text not null,
  calls bigint not null,
  input_tokens bigint not null,
  output_tokens bigint not null,
  reasoning_tokens bigint not null,
  cost_eur numeric(38, 12) not null,
  primary key (day, model)
);
